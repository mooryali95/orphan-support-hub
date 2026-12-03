import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { splitFxRates } from "@/lib/admin-ops";
import type { LaunchRow } from "@/lib/launch-readiness";
import type { HoldOverview } from "@/lib/platform-holds";

type Read = PromiseLike<{ data: unknown; error: unknown }>;
type Q = Read & { eq: (c: string, v: unknown) => Q; maybeSingle: () => Read };
type Tables = { from: (t: string) => { select: (c: string) => Q } };

/**
 * جاهزية الإطلاق للإدارة وحدها: يفحص `is_admin` أوّلاً، ثم يجمع ما يلزم من القاعدة
 * (المزوّدون والطرق المنشورة وأسعار الصرف ودول التركيز والقفلان) ومن بيئة الخادم
 * (أسماء المتغيّرات وهل ضُبطت، لا قيمها). الحساب نفسه صافٍ في launch-readiness.ts.
 */
export const getLaunchReadiness = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; rows: LaunchRow[] } | { ok: false }> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || isAdmin !== true) return { ok: false };

    const [{ launchReadiness }, { callRpc }, registry, { localCurrencyOf }, { appBaseUrl }] =
      await Promise.all([
        import("@/lib/launch-readiness"),
        import("@/lib/rpc-call"),
        import("@/lib/payments/registry"),
        import("@/lib/local-currency"),
        import("@/lib/env.server"),
      ]);
    const db = context.supabase as unknown as Tables;

    type Overview = {
      providers: { id: string; test_only: boolean; stopped: boolean; secret_refs: string[] }[];
      published: { routes: import("@/lib/payment-routes").RouteRow[] } | null;
    };
    const [pay, fx, focus, holds, emailAuth, officers] = await Promise.all([
      callRpc<Overview>(context.supabase, "admin_payment_overview"),
      callRpc<{
        rates: { base: string; quote: string; fresh: boolean; source: string; seed?: boolean }[];
      }>(context.supabase, "admin_fx_overview"),
      db.from("countries").select("code").eq("live_focus", true),
      callRpc<HoldOverview>(context.supabase, "admin_hold_overview"),
      callRpc<{ record: string; state: string; domain: string }[]>(
        context.supabase,
        "admin_email_auth_overview",
      ),
      callRpc<{ active: number; named: string[] }>(
        context.supabase,
        "admin_safeguarding_officer_ready",
      ),
    ]);
    const { COMMS_ENV_ROWS } = await import("@/lib/launch-readiness");
    const commsNames = COMMS_ENV_ROWS.map(([, name]) => name);
    const commsSet = registry.secretReadiness(commsNames);
    const { EMAIL_EVENTS_SECRET_ENV } = await import("@/lib/contact-center/email-events");

    const providers = pay.ok
      ? pay.data.providers.map((p) => {
          const code = registry.providerById(p.id);
          const names = [
            ...new Set([
              ...(p.secret_refs ?? []),
              ...(code ? registry.capabilitiesOf(code).secretNames : []),
            ]),
          ];
          const testOnly = p.test_only || (code ? registry.capabilitiesOf(code).testOnly : false);
          return {
            id: p.id,
            test_only: testOnly,
            stopped: p.stopped,
            secrets: registry.secretReadiness(names),
          };
        })
      : null;
    const s = holds.ok ? holds.data : null;
    const pending = s ? new Set(s.pending.map((r) => r.hold)) : null;

    return {
      ok: true,
      rows: launchReadiness({
        providers,
        routes: pay.ok ? (pay.data.published?.routes ?? []) : null,
        focus: focus.error ? null : ((focus.data ?? []) as { code: string }[]).map((c) => c.code),
        // صفّ المثال المزروع (seed:) لا يُحسب سعراً حقيقياً.
        fx: fx.ok ? splitFxRates(fx.data.rates).real : null,
        localCurrencyOf,
        paymentsOnHold: typeof s?.payments_on_hold === "boolean" ? s.payments_on_hold : null,
        emailOnHold: typeof s?.email_on_hold === "boolean" ? s.email_on_hold : null,
        pendingLift: pending && { payments: pending.has("payments"), email: pending.has("email") },
        paymentsEnv: process.env["PAYMENTS_ENV"] ?? null,
        effectiveEnv: registry.paymentEnv(),
        baseUrlSet: appBaseUrl() !== null,
        emailAuth: emailAuth.ok ? (emailAuth.data ?? []) : null,
        emailWebhookSecretSet: registry.secretReadiness([EMAIL_EVENTS_SECRET_ENV])[0]?.set === true,
        commsEnv: Object.fromEntries(commsSet.map((r) => [r.name, r.set])),
        // قراءةٌ فاشلة أو فارغة تبقى «تعذّر الفحص»، لا «جاهز» ولا «ناقص».
        safeguardingOfficers:
          officers.ok && officers.data
            ? { active: Number(officers.data.active) || 0, named: officers.data.named ?? [] }
            : null,
      }),
    };
  });
