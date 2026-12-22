import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { RouteRow } from "@/lib/payment-routes";
import { callRpc, untypedRpc } from "@/lib/rpc-call";

/**
 * توجيه الدفع: القراءة العامة لطرق دولة الكافل، وأدوات لوحة الإدارة. الطبقة تنقل ولا
 * تحرس: كل كتابة في القاعدة تفحص `is_admin()` وتكتب في سجلّ الإعدادات. والأسرار لا
 * تمرّ من هنا أبداً: اللوحة ترى أسماء المتغيّرات وحالها (مضبوط أو ناقص) فقط.
 */

const code2 = /* @__PURE__ */ z
  .string()
  .regex(/^[A-Za-z]{2}$/)
  .transform((s) => s.toUpperCase());

export type PublicCheckoutOptions = {
  /** دولة الكافل كما قُرّرت، ومصدرها. */
  country: string | null;
  source: "explicit" | "stored" | "account" | "edge" | "default";
  version: number | null;
  scope: string;
  featured: import("@/lib/payment-routes").CheckoutOption[];
  others: import("@/lib/payment-routes").CheckoutOption[];
  /** عملات الطرق المتاحة لدولة الكافل، تُعرض تبديلاً صريحاً لا تُخفى. */
  currencies?: string[];
  /** عملة بلد الكافل إن حصّلت بها طريقةٌ في قاعدة دولته: افتراض عملة التعهّد. */
  suggestedCurrency?: string | null;
};

/**
 * دولة الكافل وعملة بلده لورقة الدعم، بالترتيب نفسه الذي توجّه به «أدفع من» الدفع:
 * المحفوظة، ثم الحساب (`profiles.payer_country` لمن دخل)، ثم ترويسة الحافة اقتراحاً، ثم DEFAULT.
 * لا قاعدة ولا سرّ: ترويسات الطلب وحدها، فتصلح في التجربة أيضاً.
 */
export const getPayerCountry = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z.object({ stored: code2.nullable().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { edgeCountry, resolvePayerCountry } = await import("@/lib/payer-country");
    const { accountPayerCountry } = await import("@/lib/payer-country.server");
    const headers = getRequest().headers;
    return resolvePayerCountry({
      stored: data.stored ?? null,
      account: await accountPayerCountry(headers),
      edge: edgeCountry(headers),
    });
  });

/**
 * يحفظ «أدفع من» على حساب الكافل حين يختارها صراحةً وهو مسجّل الدخول، فتعود إليه على
 * جهازٍ آخر من خطوة الحساب. الكتابة لصفّه وحده عبر `set_my_payer_country`؛ null يمسحها.
 */
export const saveMyPayerCountry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ code: code2.nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const res = await callRpc<string | null>(context.supabase, "set_my_payer_country", {
      _code: data.code,
    });
    return res.ok ? { ok: true as const, code: res.data ?? null } : { ok: false as const };
  });

export const getCheckoutOptions = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z
      .object({
        country: code2.nullable().optional(),
        stored: code2.nullable().optional(),
        amount: z.number().min(0).max(1_000_000),
        currency: z.string().regex(/^[A-Z]{3}$/),
        recurring: z.boolean(),
        /** الضيف لا يرى التحويل اليدوي: لا يُطابَق إلا بعقدٍ في حساب. */
        audience: z.enum(["guest", "account"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<PublicCheckoutOptions> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { edgeCountry, resolvePayerCountry } = await import("@/lib/payer-country");
    const { localCurrencyOf } = await import("@/lib/local-currency");
    const { resolveCheckoutOptions } = await import("@/lib/payment-routes");
    const { isProviderReady, paymentEnv } = await import("@/lib/payments/registry");
    const env = paymentEnv();
    const payer = resolvePayerCountry({
      explicit: data.country,
      stored: data.stored,
      edge: edgeCountry(getRequest().headers),
    });
    const { publicClient } = await import("@/lib/protection.functions");
    // بيئة الاختبار تقرأ طرق test من دالةٍ للخادم وحده؛ live تبقى على القراءة العامة.
    const res =
      env === "test"
        ? await untypedRpc(
            (await import("@/integrations/supabase/client.server")).supabaseAdmin,
          ).rpc("server_checkout_options", { _country: payer.code, _env: "test" })
        : await untypedRpc(publicClient()).rpc("public_checkout_options", {
            _country: payer.code,
          });
    // قراءةٌ تعذّرت ليست «لا طريقة»: تُرمى، فتقول الورقة ذلك وتعيدها، ولا يُقال «لم يُفتح بعد»
    if (res.error) throw new Error("checkout_options_unread");
    const body = (res.data ?? {}) as { version?: number | null; methods?: RouteRow[] };
    const routes = Array.isArray(body.methods) ? body.methods : [];
    const out = resolveCheckoutOptions({
      routes,
      country: payer.code,
      amount: data.amount,
      currency: data.currency,
      recurring: data.recurring,
      audience: data.audience ?? "guest",
      localCurrency: localCurrencyOf(payer.code),
      env,
      ready: (p) => isProviderReady(p, env),
    });
    return {
      country: payer.code,
      source: payer.source,
      version: body.version ?? null,
      scope: out.scope,
      featured: out.featured,
      others: out.others,
      currencies: out.currencies,
      suggestedCurrency: out.suggestedCurrency,
    };
  });

/* ------------------------------------------------------------------ */
/* الإدارة                                                             */
/* ------------------------------------------------------------------ */

export type AdminRouteSet = {
  id: string;
  version: number;
  status: "draft" | "pending" | "published" | "archived";
  note: string | null;
  created_by: string | null;
  approved_by?: string | null;
  published_at?: string | null;
  submitted_at?: string | null;
  /** من أرسل المسودة، وكلّ من أنشأها أو عدّلها: لا يعتمدها أحدٌ منهم. */
  submitted_by?: string | null;
  editors?: string[];
  routes: RouteRow[];
};

export type AdminProvider = {
  id: string;
  label_ar: string;
  label_en: string;
  kind: "hosted" | "manual" | "sandbox";
  test_only: boolean;
  stopped: boolean;
  /** من الكود لا من القاعدة: هل للمحوّل ملفٌّ مسجّل، وهل هو جاهز في كل وضع. */
  registered: boolean;
  ready: { test: boolean; live: boolean };
  secrets: { name: string; set: boolean }[];
};

export type PaymentAdminOverview = {
  me: string | null;
  providers: AdminProvider[];
  published: AdminRouteSet | null;
  draft: AdminRouteSet | null;
  audit: {
    at: string;
    actor: string | null;
    action: string;
    detail: { scope?: string; note?: string; version?: number; provider?: string };
  }[];
};

type RawOverview = Omit<PaymentAdminOverview, "providers"> & {
  providers: (Omit<AdminProvider, "registered" | "ready" | "secrets"> & {
    secret_refs: string[];
  })[];
};

export const getPaymentAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const res = await callRpc<RawOverview>(context.supabase, "admin_payment_overview");
    if (!res.ok) return res;
    const { providerById, isProviderReady, capabilitiesOf, secretReadiness } =
      await import("@/lib/payments/registry");
    const providers: AdminProvider[] = res.data.providers.map(({ secret_refs, ...p }) => {
      const code = providerById(p.id);
      const names = [
        ...new Set([...(secret_refs ?? []), ...(code ? capabilitiesOf(code).secretNames : [])]),
      ];
      return {
        ...p,
        registered: Boolean(code),
        ready: { test: isProviderReady(p.id, "test"), live: isProviderReady(p.id, "live") },
        secrets: secretReadiness(names),
      };
    });
    return { ok: true as const, data: { ...res.data, providers } satisfies PaymentAdminOverview };
  });

const uuid = /* @__PURE__ */ z.string().uuid();
const routeInput = /* @__PURE__ */ z.object({
  provider: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
  method: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
  label_ar: z.string().trim().min(1).max(80),
  label_en: z.string().trim().min(1).max(80),
  currency: z.string().regex(/^[A-Z]{3}$/),
  min: z.number().min(0).nullable(),
  max: z.number().positive().nullable(),
  recurring: z.boolean(),
  enabled: z.boolean(),
  env: z.enum(["test", "live"]),
});

export const openPaymentDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => callRpc<string>(context.supabase, "admin_payment_draft_open"));

export const savePaymentRoutes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        set: uuid,
        scope: z.union([z.literal("DEFAULT"), code2]),
        routes: z.array(routeInput).max(20),
      })
      .parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<null>(context.supabase, "admin_payment_routes_save", {
      _set: data.set,
      _scope: data.scope,
      _routes: data.routes,
    }),
  );

/** نسخ طرق نطاقٍ إلى دولٍ عدّة داخل المسودة: الناسخ يصير محرّراً فلا يعتمد النسخة. */
export const copyPaymentRoutes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        set: uuid,
        from: z.union([z.literal("DEFAULT"), code2]),
        to: z.array(code2).min(1).max(60),
      })
      .parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<number>(context.supabase, "admin_payment_routes_copy", {
      _set: data.set,
      _from: data.from,
      _to: data.to,
    }),
  );

const setOnly = /* @__PURE__ */ z.object({ set: uuid });
const withNote = /* @__PURE__ */ z.object({ set: uuid, note: z.string().trim().max(500) });

export const submitPaymentDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => setOnly.parse(input))
  .handler(({ data, context }) =>
    callRpc<null>(context.supabase, "admin_payment_draft_submit", { _set: data.set }),
  );

export const returnPaymentDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => withNote.parse(input))
  .handler(({ data, context }) =>
    callRpc<null>(context.supabase, "admin_payment_draft_return", {
      _set: data.set,
      _note: data.note,
    }),
  );

export const discardPaymentDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => setOnly.parse(input))
  .handler(({ data, context }) =>
    callRpc<null>(context.supabase, "admin_payment_draft_discard", { _set: data.set }),
  );

export const publishPaymentDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => withNote.parse(input))
  .handler(({ data, context }) =>
    callRpc<number>(context.supabase, "admin_payment_publish", {
      _set: data.set,
      _note: data.note,
    }),
  );

export const stopPaymentProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        provider: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
        stopped: z.boolean(),
        note: z.string().trim().max(500),
      })
      .parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<null>(context.supabase, "admin_payment_provider_stop", {
      _provider: data.provider,
      _stopped: data.stopped,
      _note: data.note,
    }),
  );
