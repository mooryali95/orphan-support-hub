import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { splitFxRates } from "@/lib/admin-ops";
import { z } from "zod";

import { ATTEST_ITEMS, type LaunchRow } from "@/lib/launch-readiness";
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
    const [
      pay,
      fx,
      focus,
      holds,
      emailAuth,
      officers,
      schema,
      attest,
      jobs,
      mfa,
      amounts,
      transfer,
    ] = await Promise.all([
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
      callRpc<string | null>(context.supabase, "admin_schema_version"),
      callRpc<import("@/lib/launch-readiness").Attestation[]>(
        context.supabase,
        "admin_launch_attest_overview",
      ),
      callRpc<{ job: string; age_minutes: number | null }[]>(
        context.supabase,
        "admin_ops_job_ages",
      ),
      callRpc<{ without_mfa: number; grace_end: string; countries: string[] }>(
        context.supabase,
        "admin_staff_mfa_readiness",
      ),
      callRpc<{ live: Record<string, { currency: string; amount: number }[]> }>(
        context.supabase,
        "admin_sponsorship_amount_overview",
      ),
      callRpc<{ settings: { country: string; fee_policy: string; missing: string[] }[] }>(
        context.supabase,
        "admin_transfer_readiness",
      ),
    ]);
    // brand.json directly: brand.ts pulls the locale runtime into this server function
    const { owner } = (await import("@/config/brand.json")).default;
    const { COMMS_ENV_ROWS, CRON_SECRET_NAME, ERROR_REPORTER_NAMES, HEARTBEAT_NAMES } =
      await import("@/lib/launch-readiness");
    const opsSet = registry.secretReadiness([
      CRON_SECRET_NAME,
      ...HEARTBEAT_NAMES,
      ...ERROR_REPORTER_NAMES,
    ]);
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
        sponsorshipAmounts: amounts.ok ? (amounts.data?.live ?? null) : null,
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
        schemaVersion: schema.ok ? (schema.data ?? null) : null,
        attestations: attest.ok ? (attest.data ?? []) : null,
        opsEnv: Object.fromEntries(opsSet.map((r) => [r.name, r.set])),
        jobAges: jobs.ok ? (jobs.data ?? []) : null,
        staffMfa:
          mfa.ok && mfa.data
            ? {
                without_mfa: Number(mfa.data.without_mfa) || 0,
                grace_end: String(mfa.data.grace_end),
                countries: mfa.data.countries ?? [],
              }
            : null,
        transfer: transfer.ok ? (transfer.data?.settings ?? null) : null,
        privacyContact: {
          contact: owner.privacyContact.trim() !== "",
          postal: owner.postalAddress.trim() !== "",
        },
      }),
    };
  });

/** آخر إقرارٍ لكلّ بندٍ يدوي؛ القاعدة تفحص `is_admin`. */
export const getLaunchAttestations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { callRpc } = await import("@/lib/rpc-call");
    const r = await callRpc<import("@/lib/launch-readiness").Attestation[]>(
      context.supabase,
      "admin_launch_attest_overview",
    );
    return r.ok ? { ok: true as const, data: r.data ?? [] } : { ok: false as const };
  });

/** إقرارٌ أو سحبٌ بسببٍ مكتوب (`admin_launch_attest`، تدقيقٌ للإضافة وحدها). */
export const setLaunchAttestation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        item: z.enum(ATTEST_ITEMS),
        state: z.enum(["attested", "revoked"]),
        note: z.string().trim().min(5).max(500),
        drillOn: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { callRpc } = await import("@/lib/rpc-call");
    const r = await callRpc<number>(context.supabase, "admin_launch_attest", {
      _item: data.item,
      _state: data.state,
      _note: data.note,
      _drill_on: data.drillOn ?? null,
    });
    return { ok: r.ok };
  });
