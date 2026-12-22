import { limitedFetch } from "@/lib/fetch-timeout";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ClaimFlowDeps } from "@/lib/guest-claim-flow";
import { GUEST_AMOUNT_MIN, GUEST_CAP_DEFAULT, guestAmountCap } from "@/lib/guest-cap";

/**
 * الدعم بلا حساب: «ادعم الآن، ثم سجّل لترى أثرك».
 *
 * الدفع لا يُحجب بالتسجيل: `startGuestCheckout` تعمل بلا مصادقة، والمزوّد
 * يجمع البريد والبطاقة. التفعيل في الـwebhook وحده. والربط بحسابٍ بعد الدفع
 * بشرطين: رمز المطالبة، وبريدٌ مؤكَّد برمز دخولٍ يساوي بريد المزوّد.
 * صاحب الحساب يدفع التأهيل والعيني من الطريق نفسه (`startAccountCheckout`): معرّفه من جلسته
 * وحدها، والقاعدة تربط الدفعة به لحظة تأكيدها بلا رمزٍ ولا مطابقة بريد.
 *
 * الجداول ممنوعةٌ على العميل (RLS بلا سياسة)، فكلّ قراءةٍ وكتابة هنا بمفتاح
 * الخدمة عبر دوالّ معرَّفة الصلاحية، بعد حدّ المعدّل.
 */

export type Rpc = {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
};

async function admin(): Promise<Rpc> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Rpc;
}

/** عميلٌ بالمفتاح العامّ بلا جلسةٍ محفوظة: لإرسال رمز الدخول والتحقّق منه. */
async function publicAuthClient() {
  const { createClient } = await import("@supabase/supabase-js");
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) {
          h.delete("Authorization");
        }
        h.set("apikey", key);
        return limitedFetch(input, { ...init, headers: h });
      },
    },
  });
}

/** حدّ مبلغ الضيف بالدولار؛ الحدّ بكلّ عملة في `guestAmountCap` (يطابق `guest_amount_cap(text)`). */
export const GUEST_AMOUNT_CAP = GUEST_CAP_DEFAULT;

const RATE_LIMITED = "محاولات كثيرة في وقت قصير. أعد المحاولة بعد قليل.";
const START_FAILED = "تعذّر بدء الدفع، حاول لاحقاً.";
const COUNTRY_NOT_OPEN = "الدعم في هذه الدولة لم يُفتح بعد.";
const ACCOUNT_COUNTRY_NOT_OPEN =
  "الدفع لهذه الدولة لم يُفتح بعد. يمكنك تسجيل دعمك تعهّداً، ولا يُخصم منك شيء.";
const METHOD_UNAVAILABLE =
  "طريقة الدفع هذه لم تعد متاحة لبلدك بهذا المبلغ والعملة. اختر طريقةً معروضة أو سجّل دعمك تعهّداً بحسابك.";

function createError(code: string): string {
  if (code.includes("guest_amount_cap"))
    return "المبلغ فوق حدّ الدفع بلا حساب لهذه العملة. للمبالغ الأكبر ادخل بحسابك.";
  if (code.includes("country_not_active")) return COUNTRY_NOT_OPEN;
  if (code.includes("currency_not_payable"))
    return "هذه العملة غير متاحة لهذا الهدف. اختر عملةً أخرى.";
  if (code.includes("target_not_found")) return "الهدف المختار غير متاح الآن.";
  if (code.includes("guest_child_not_supported"))
    return "كفالة طفلٍ بعينه تحتاج حساباً الآن. يمكنك دعم هذا المكان مباشرة.";
  if (code.includes("fund_office_mismatch"))
    return "المكتب المختار لم يعد متاحاً. اختر مستوىً آخر.";
  return START_FAILED;
}

/** دالّةٌ لا ثابت: ما لا يستدعيه المتصفّح يُسقطه الحزم، فلا تحمل /support مكتبة التحقّق. */
const startShape = () =>
  z.object({
    kind: z.enum(["qualification", "in_kind"]),
    targetType: z.enum(["group", "region", "country", "institution"]),
    target: z.string().trim().min(1).max(200),
    amount: z.number().min(GUEST_AMOUNT_MIN),
    currency: z.string().regex(/^[A-Z]{3}$/),
    country: z.string().regex(/^[A-Z]{2}$/),
    /** معرّف جهازٍ عشوائيّ من المتصفّح: قيدٌ إضافيّ على العنوان لا بديلٌ عنه. */
    device: z
      .string()
      .regex(/^[A-Za-z0-9_-]{16,64}$/)
      .optional(),
    /**
     * الطريقة التي عُرضت للكافل واختارها (مزوّدٌ وطريقة)، ودولته كما اختارها صراحةً إن
     * فعل. الخادم يعيد حلّ الطرق المنشورة ويرفض ما ليس بينها، ولا يرجع إلى مزوّدٍ آخر.
     */
    provider: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
    method: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
    payerCountry: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    /** الدولة التي عرضتها «أدفع من» (قد تكون اقتراح الحافة): التوجيه لا يتبع الحافة إلا بها. */
    shownCountry: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    /** المقابل المحلي الذي عُرض بصفّ سعره: يُحفظ كما رآه الكافل أو يُرفض بالرقم الجديد. */
    shownQuote: z
      .object({
        rateId: z.string().uuid(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        amount: z.number().positive(),
      })
      .nullable()
      .optional(),
    /** مستوى الدعم فوق هدف «دولة»: «عامّ بتقدير الندوة» متاحٌ للضيف أيضاً (قرار المالك). */
    fundLevel: z.enum(["country", "office", "wamy_general"]).optional(),
    fundOffice: z.string().uuid().optional(),
  });

type StartData = z.infer<ReturnType<typeof startShape>>;
const levelFitsTarget = (v: StartData) => !v.fundLevel || v.targetType === "country";
const officeWithLevel = (v: StartData) => (v.fundLevel === "office") === Boolean(v.fundOffice);

const startInput = /* @__PURE__ */ startShape()
  .refine(levelFitsTarget, { path: ["fundLevel"] })
  .refine(officeWithLevel, { path: ["fundOffice"] })
  .refine((v) => v.amount <= guestAmountCap(v.currency), {
    message: "guest_amount_cap",
    path: ["amount"],
  });

/** من الحساب: التحقّق نفسه، وحدّ المبلغ حدّ التعهّد (`createPledge`) لا حدّ الضيف. */
const accountStartInput = /* @__PURE__ */ startShape()
  .extend({ amount: z.number().min(GUEST_AMOUNT_MIN).max(1_000_000) })
  .refine(levelFitsTarget, { path: ["fundLevel"] })
  .refine(officeWithLevel, { path: ["fundOffice"] });

export type GuestStartResult =
  | { ok: true; checkoutUrl: string; guestId: string; token: string }
  | { ok: false; error: string; unavailable?: true };

/**
 * بدء دفعة الدعم، للضيف ولصاحب الحساب معاً: الطريقة من المنشور وحده، والحجب، والمقابل
 * المعروض، ثم سجلّ الدعم وجلسة المزوّد. `account` من جلسةٍ تحقّق منها الخادم أو null.
 *
 * صاحب الحساب لا يُترك بين زرّين لا يعملان: ما لا يُصلحه بتغيير اختياره (دولةٌ لم يُفتح
 * تحصيلها، أو عطلٌ عندنا أو عند المزوّد، أو قاعدةٌ لم تصلها هجرة هذا المسار بعد) يعود
 * `unavailable`، فتعرض الورقة التعهّد فوراً. والضيف لا تعهّد له، فجوابه كما كان.
 */
async function startSupportCheckout(
  data: StartData,
  request: Request,
  account: string | null,
): Promise<GuestStartResult> {
  const { CurrencyNotSupportedError, providerById, loadStoppedProviders } =
    await import("@/lib/payments");
  const pledgeInstead = account ? ({ unavailable: true } as const) : {};
  const db = await admin();
  // الطريقة تُقبل فقط إن كانت بين الطرق المنشورة لدولة الكافل الآن، بهذه العملة
  // وهذا المبلغ، لدفعةٍ واحدة، بمحوّلٍ جاهز غير موقوف. التحويل اليدوي لا يُعرض في هذه
  // الورقة لأحد (`audience: "guest"`) ولا يُستبدل ببطاقة: ما لم يُعرض لا يُحصَّل به.
  const stopped = await loadStoppedProviders(db as never);
  const { routedChoice } = await import("@/lib/payment-route-server");
  const routed = await routedChoice({
    headers: request.headers,
    explicit: data.payerCountry ?? null,
    shownCountry: data.shownCountry ?? null,
    amount: data.amount,
    currency: data.currency,
    recurring: false,
    audience: "guest",
    stopped,
    provider: data.provider,
    method: data.method,
  });
  const provider = routed.ok ? providerById(routed.option.provider) : null;
  if (!routed.ok || !provider || provider.id === "manual") {
    return { ok: false, error: METHOD_UNAVAILABLE, unavailable: true };
  }
  if (!provider.supportsCurrency?.(data.currency, false)) {
    return {
      ok: false,
      error: `الدفع الإلكتروني لا يقبل ${data.currency} بعد. اختر عملةً أخرى.`,
      ...pledgeInstead,
    };
  }

  const hold = await db.rpc("payment_hold_state");
  const held = (hold.data as { payments_on_hold?: boolean } | null)?.payments_on_hold ?? true;
  if (hold.error || held) {
    return {
      ok: false,
      unavailable: true,
      error: "التحصيل الإلكتروني موقوف مؤقتاً. يمكنك تسجيل دعمك تعهّداً بحسابك.",
    };
  }

  // المقابل بعملة بلد الكافل كما عُرض له: يُتحقَّق قبل إنشاء أيّ شيء، فإن تغيّر السعر
  // رُفض الطلب بالرقم الجديد قبل الخصم. لصفحة الشكر والإيصال، لا يغيّر المبلغ.
  const { displaySnapshotFor } = await import("@/lib/fx-snapshot.server");
  const display = await displaySnapshotFor(
    routed.country,
    data.amount,
    data.currency,
    data.shownQuote,
  );
  if (!display.ok) return { ok: false, error: display.error };

  const { generateClaimToken, hashClaimToken } = await import("@/lib/claim-token");
  const token = generateClaimToken();
  // عنوان الضيف مجزّأً لأنه بلا اسم؛ وصاحب الحساب معروفٌ بحسابه فلا يُحفظ عنوانه.
  const { identityOf } = await import("@/lib/rate-limit");
  const ipHash = account ? null : (await identityOf(request)).slice(2);
  const created = await db.rpc("create_guest_support", {
    _support_kind: data.kind,
    _target_type: data.targetType,
    _target: data.target,
    _amount: data.amount,
    _currency: data.currency,
    _country: data.country,
    _token_hash: await hashClaimToken(token),
    _ip_hash: ipHash,
    _payer_country: routed.country,
    _payer_country_source: routed.source,
    // لا يُرسل للضيف: نداؤه يبقى كما كان
    ...(account ? { _account: account } : {}),
  });
  if (created.error || typeof created.data !== "string") {
    const error = createError(created.error?.message ?? "");
    if (account && error === COUNTRY_NOT_OPEN) {
      return { ok: false, error: ACCOUNT_COUNTRY_NOT_OPEN, unavailable: true };
    }
    if (error !== START_FAILED) return { ok: false, error };
    const { logServerError } = await import("@/lib/server-log");
    logServerError("guest_checkout.create", created.error?.message ?? "no id", {});
    return { ok: false, error, ...pledgeInstead };
  }
  const guestId = created.data;
  if (data.fundLevel && data.fundLevel !== "country") {
    // قبل الدفع وحده: المُشغِّل يفحص المكتب ودولته، والعملة بقيت عملة طريق دولة الدافع.
    const lvl = await (
      db as unknown as {
        from(t: string): {
          update(v: object): {
            eq(c: string, v: string): PromiseLike<{ error: unknown }>;
          };
        };
      }
    )
      .from("guest_supports")
      .update({ fund_level: data.fundLevel, fund_office_id: data.fundOffice ?? null })
      .eq("id", guestId);
    if (lvl.error) return { ok: false, error: createError("fund_office_mismatch") };
  }
  if (display.columns.display_currency) {
    await (
      db as unknown as {
        from(t: string): {
          update(v: object): { eq(c: string, v: string): PromiseLike<unknown> };
        };
      }
    )
      .from("guest_supports")
      .update(display.columns)
      .eq("id", guestId);
  }

  const { appBaseUrl } = await import("@/lib/env.server");
  const origin = appBaseUrl() ?? "";
  let session;
  try {
    session = await provider.createCheckout({
      guestSupportId: guestId,
      amount: data.amount,
      currency: data.currency,
      recurring: false,
      idempotencyKey: `guest:${guestId}:${new Date().toISOString().slice(0, 7)}`,
      description: `دعم ${data.country}، ${data.currency} ${data.amount}`,
      // لا شيء سرّيّ في رابط العودة: الرمز يبقى في المتصفّح.
      returnUrl: `${origin}/support/thanks?g=${guestId}`,
      cancelUrl: `${origin}/support?payment=cancelled`,
    });
  } catch (cause) {
    if (cause instanceof CurrencyNotSupportedError) {
      return {
        ok: false,
        error: `الدفع الإلكتروني لا يقبل ${data.currency} بعد.`,
        ...pledgeInstead,
      };
    }
    const { logServerError } = await import("@/lib/server-log");
    logServerError("guest_checkout.create", cause, {});
    return { ok: false, error: START_FAILED, ...pledgeInstead };
  }

  const attached = await db.rpc("attach_guest_checkout", {
    _guest: guestId,
    _provider: provider.id,
    _checkout_id: session.providerCheckoutId,
    _method: routed.option.method,
    _route_version: routed.version,
  });
  if (attached.error) {
    const { logServerError } = await import("@/lib/server-log");
    logServerError("guest_checkout.attach", attached.error.message, {});
  }
  return { ok: true, checkoutUrl: session.checkoutUrl, guestId, token };
}

export const startGuestCheckout = createServerFn({ method: "POST" })
  .validator((input: unknown) => startInput.parse(input))
  .handler(async ({ data }): Promise<GuestStartResult> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const request = getRequest();
    const { guestIdentities, hitAll } = await import("@/lib/rate-limit");
    const verdict = await hitAll("guest_checkout", await guestIdentities(request, data.device));
    if (!verdict.allowed) return { ok: false, error: RATE_LIMITED };
    return startSupportCheckout(data, request, null);
  });

/**
 * الدفع نفسه لمن سجّل دخوله: الحساب من جلسته لا من الطلب، والمعدّل له لا لعنوانه. الشكل
 * المعاد هو نفسه، فيبقى الرمز في المتصفّح وتعرض صفحة الشكر الإيصال.
 */
export const startAccountCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => accountStartInput.parse(input))
  .handler(async ({ data, context }): Promise<GuestStartResult> => {
    const { hitRateLimit } = await import("@/lib/rate-limit");
    if (!(await hitRateLimit("checkout", `u:${context.userId}`)).allowed) {
      return { ok: false, error: RATE_LIMITED };
    }
    const { getRequest } = await import("@tanstack/react-start/server");
    return startSupportCheckout(data, getRequest(), context.userId);
  });

const tokenInput = /* @__PURE__ */ z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export type GuestReceipt = {
  status:
    | "pending_payment"
    | "paid"
    | "past_due"
    | "cancelled"
    | "refunded"
    | "disputed"
    | "claimed"
    | "needs_review";
  amount: number;
  currency: string;
  country: string;
  support_kind: "qualification" | "in_kind" | "sponsorship";
  /** كفالة طفلٍ شهرية: البلد والحجز والمهلة فقط، بلا معرّف طفلٍ ولا اسم. */
  kind?: "child_monthly";
  reserved?: boolean;
  claim_deadline?: string | null;
  cancellable?: boolean;
  receipt_no: string | null;
  /** المقابل بعملة بلد الكافل كما عُرض قبل الدفع (تقريبي)، بسعره وتاريخه. */
  display?: import("@/lib/fx-display").DisplaySnapshot | null;
  /** سطر الإيصال بالعملتين والسعر وتاريخه، جاهزاً لكل لغة. */
  displayLine?: { ar: string; en: string } | null;
  paid_at: string | null;
  email_hint: string | null;
  claimable: boolean;
  /** بريد الإيصال برابط المطالبة في الطابور أو أُرسل، والبريد غير محجوب. */
  receipt_emailed: boolean;
  /** ما رُدّ من الدفعة بعملتها، وحال الردّ: لا شيء، أو جزئيّ، أو كامل. */
  refunded_amount?: number;
  refund_state?: "none" | "partial" | "full";
  /** مستوى الدعم (طفل، منطقة، دولة، مكتب، عامّ بتقدير الندوة) بالتسمية نفسها قبل الدفع. */
  fund_level?: string | null;
  /** دُفع من حسابٍ مسجَّل ورُبط به من نفسه: لا مطالبة ولا دعوة تسجيل. */
  by_account?: boolean;
};

/** الإيصال لمن يحمل الرمز وحده: المبلغ والدولة ورقم الإيصال، بلا طفلٍ ولا بريدٍ كامل. */
export const getGuestReceipt = createServerFn({ method: "POST" })
  .validator((input: unknown) => tokenInput.extend({ guestId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { limitCurrentRequest } = await import("@/lib/rate-limit");
    const verdict = await limitCurrentRequest("search");
    if (!verdict.allowed) return { ok: false as const, receipt: null };
    const { hashClaimToken } = await import("@/lib/claim-token");
    const db = await admin();
    const res = await db.rpc("public_guest_receipt", {
      _guest: data.guestId,
      _token_hash: await hashClaimToken(data.token),
    });
    if (res.error) return { ok: false as const, receipt: null };
    const receipt = (res.data as GuestReceipt | null) ?? null;
    if (!receipt) return { ok: true as const, receipt: null };
    // الرمز صحيحٌ (أعادت الدالّة الإيصال): يُضاف المقابل المحلي المحفوظ وسعره وتاريخه.
    const shown = await (
      db as unknown as {
        from(t: string): {
          select(c: string): {
            eq(c: string, v: string): { maybeSingle(): PromiseLike<{ data: unknown }> };
          };
        };
      }
    )
      .from("guest_supports")
      .select("display_currency, display_amount, display_rate, display_as_of, fund_level")
      .eq("id", data.guestId)
      .maybeSingle();
    const d = (shown.data ?? null) as {
      display_currency: string | null;
      display_amount: number | string | null;
      display_rate: number | string | null;
      display_as_of: string | null;
      fund_level?: string | null;
    } | null;
    const display =
      d?.display_currency && d.display_amount != null && d.display_rate != null && d.display_as_of
        ? {
            currency: d.display_currency,
            amount: Number(d.display_amount),
            rate: Number(d.display_rate),
            asOf: d.display_as_of,
          }
        : null;
    // السطر يُبنى هنا بالعربية والإنجليزية، فلا تحمل صفحة الشكر وحدة الصرف.
    let displayLine: { ar: string; en: string } | null = null;
    if (display) {
      const { receiptFxLine } = await import("@/lib/fx-display");
      const { formatMoney } = await import("@/lib/format");
      const charged = { amount: Number(receipt.amount), currency: receipt.currency };
      displayLine = {
        ar: receiptFxLine(display, charged, "ar", formatMoney),
        en: receiptFxLine(display, charged, "en", formatMoney),
      };
    }
    return {
      ok: true as const,
      receipt: {
        ...receipt,
        display,
        displayLine,
        fund_level: d?.fund_level ?? null,
      } satisfies GuestReceipt,
    };
  });

const CLAIM_MESSAGES: Record<string, string> = {
  invalid: "هذا الرابط غير صالح.",
  refunded: "رُدّ مبلغ هذا الدعم كاملاً، فلا شيء يُربط بحسابك. شكراً لك.",
  used: "رُبط هذا الدعم بحسابٍ من قبل.",
  expired: "انتهت صلاحية هذا الرابط.",
  locked: "أُقفل هذا الرابط بعد محاولاتٍ كثيرة. تواصل معنا.",
  not_paid: "لم يتأكّد الدفع بعد. أعد المحاولة بعد قليل.",
  email_mismatch: "هذا الدعم مسجّل ببريدٍ آخر. ادخل بالبريد الذي دفعت به.",
  email_unconfirmed: "أكّد بريدك أوّلاً ثم أعد المحاولة.",
  sign_in_required: "لهذا البريد حسابٌ على المنصّة. ادخل إليه أوّلاً ثم اربط دعمك.",
  bad_code: "الرمز غير صحيح أو انتهت صلاحيته.",
  send_failed: "تعذّر إرسال الرمز. حاول بعد قليل.",
  verify_unavailable: "تعذّر التحقّق من الرمز الآن. حاول بعد قليل؛ لم تُحسب عليك محاولة.",
  rate_limited: RATE_LIMITED,
  elevated_account:
    "حسابات الإدارة وفرق الدول لا تستقبل دعماً دُفع ببريدٍ آخر. ادخل بالبريد الذي دفعت به، أو بحساب داعمٍ منفصل.",
  same_email: "هذا الحساب ببريد الدفع نفسه، فاربط دعمك مباشرة.",
  account_limited: "بلغ هذا الحساب حدّ الربط ببريدٍ آخر اليوم. حاول غداً.",
  proof_required: "اطلب رمز التحقّق إلى بريد الدفع أوّلاً.",
  consent_required: "أكّد الموافقة على الربط أوّلاً.",
  bad_format: "الرمز ستّة أرقام.",
  mfa_required: "فعّلت التحقّق الثنائي لحسابك، فأكمله عند الدخول ثم أعد المحاولة.",
};

export function claimMessage(code: string): string {
  return CLAIM_MESSAGES[code] ?? "تعذّر الربط. حاول لاحقاً.";
}

async function claimFlowDeps(): Promise<ClaimFlowDeps> {
  const db = await admin();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const client = await publicAuthClient();
  const { logServerError } = await import("@/lib/server-log");
  return {
    rpc: (fn: string, args: Record<string, unknown>) => db.rpc(fn, args),
    sendOtp: async (email: string) => {
      // ينشئ الحساب (غير مؤكَّد) إن لم يوجد؛ لا يصير صالحاً إلا بإدخال الرمز.
      const { error } = await client.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      });
      if (error) logServerError("guest_claim.send", error.message, {});
      return { error: error?.message ?? null };
    },
    verifyOtp: async (email: string, code: string) => {
      const { data, error } = await client.auth.verifyOtp({ email, token: code, type: "email" });
      return {
        session: data.session
          ? { access_token: data.session.access_token, refresh_token: data.session.refresh_token }
          : null,
        userId: data.user?.id ?? null,
        error: error
          ? {
              code: (error as { code?: string }).code,
              status: (error as { status?: number }).status,
              message: error.message,
            }
          : null,
      };
    },
    revoke: async (accessToken: string) => {
      const { error } = await supabaseAdmin.auth.admin.signOut(accessToken, "global");
      if (error) logServerError("guest_claim.revoke", error.message, {});
    },
  };
}

/**
 * يرسل رمز دخولٍ إلى بريد الدفع نفسه، لبريدٍ بلا حسابٍ سابق وحده؛ البريد لا
 * يُعاد إلى المتصفّح ولا يُعدَّل. لبريدٍ له حساب: `sign_in_required`.
 */
export const sendGuestClaimCode = createServerFn({ method: "POST" })
  .validator((input: unknown) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const { limitCurrentRequest } = await import("@/lib/rate-limit");
    if (!(await limitCurrentRequest("claim")).allowed) {
      return { ok: false as const, code: "rate_limited", error: claimMessage("rate_limited") };
    }
    const [{ hashClaimToken }, { beginClaimSend }] = await Promise.all([
      import("@/lib/claim-token"),
      import("@/lib/guest-claim-flow"),
    ]);
    const res = await beginClaimSend(await claimFlowDeps(), await hashClaimToken(data.token));
    if (!res.ok) return { ok: false as const, code: res.code, error: claimMessage(res.code) };
    return { ok: true as const };
  });

/**
 * يتحقّق من رمز الدخول على بريد الدفع. الجلسة لا تُسلَّم إلا لحسابٍ أنشأه هذا
 * المسار وبقي داعماً عادياً (`src/lib/guest-claim-flow.ts`)؛ وإلا تُبطل فوراً.
 */
export const verifyGuestClaimCode = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    tokenInput.extend({ code: z.string().regex(/^[0-9]{6,8}$/) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { limitCurrentRequest } = await import("@/lib/rate-limit");
    if (!(await limitCurrentRequest("claim")).allowed) {
      return { ok: false as const, code: "rate_limited", error: claimMessage("rate_limited") };
    }
    const [{ hashClaimToken }, { verifyClaimCode }] = await Promise.all([
      import("@/lib/claim-token"),
      import("@/lib/guest-claim-flow"),
    ]);
    const res = await verifyClaimCode(
      await claimFlowDeps(),
      await hashClaimToken(data.token),
      data.code,
    );
    if (!res.ok) return { ok: false as const, code: res.code, error: claimMessage(res.code) };
    return { ok: true as const, session: res.session };
  });

/** الإلغاء بنقرةٍ بلا حساب، بالرمز نفسه: يوقف ما بعد الشهر الأوّل ويفكّ الحجز. */
export const cancelGuestMonthly = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z
      .object({ guestId: z.string().uuid(), token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { limitCurrentRequest } = await import("@/lib/rate-limit");
    if (!(await limitCurrentRequest("claim")).allowed) return { ok: false as const };
    const { hashClaimToken } = await import("@/lib/claim-token");
    const db = await admin();
    const res = await db.rpc("guest_cancel_monthly", {
      _guest: data.guestId,
      _token_hash: await hashClaimToken(data.token),
    });
    const out = res.data as { ok?: boolean } | null;
    return { ok: Boolean(!res.error && out?.ok) };
  });
