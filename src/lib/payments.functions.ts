import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { GIFT_RELATIONS } from "@/lib/gift-dedication";
import { guestAmountCap } from "@/lib/guest-cap";
import { placeRefusal } from "@/lib/payments/support-open";
import { refuse, type Refusal } from "@/lib/start-refusals";

/**
 * بدء الدفع.
 *
 * الكفالة تُنشأ أولاً بحالة `pending_payment` (لا يستطيع العميل غير ذلك،
 * إصلاح C2)، ثم يبدأ الكافل الدفع من هنا. تفعيل العقد لا يحدث في هذه
 * الدالة إطلاقاً — بل في webhook المزوّد وحده.
 */

/**
 * حال التعليق كما تقرأه القاعدة.
 *
 * التعليق إعداد في القاعدة لا متغيّر بيئة: رفعه قرار تشغيلي يُتّخذ حين
 * يصل جواب المزوّد، ولا ينبغي أن يحتاج إعادة نشر. والافتراض `true`
 * فبيئة جديدة تبدأ معلَّقة لا مفتوحة.
 */
async function readHold(supabase: unknown) {
  const { data: raw } = await (supabase as { rpc: (fn: string) => Promise<{ data: unknown }> }).rpc(
    "payment_hold_state",
  );
  const data = raw as { payments_on_hold?: boolean; payments_hold_reason?: string | null } | null;

  // تعذّرت القراءة: يُفترض التعليق. الفشل إلى الجانب الآمن.
  return {
    onHold: data?.payments_on_hold ?? true,
    reason: data?.payments_hold_reason ?? refuse("collection_held").error,
  };
}

/**
 * شروط التحصيل المحفوظة مع الكفالة (هجرة العملة الموحّدة): ما اتُّفق على
 * تحصيله بعملة الدفع. العمودان أحدث من الأنواع المولَّدة، فيُقرآن بنوعٍ محلّي؛
 * وإن غابا (هجرةٌ لم تُطبَّق) أو فرغا عاد null فيُحصَّل مبلغ الكفالة بعملتها.
 * أيّ خطأٍ آخر يوقف الدفع: تحصيل مبلغ الحاجة بعملتها عن كفالةٍ اتُّفق على
 * غيرها خطأٌ ماليّ لا يُخاطَر به لتعذّر قراءة.
 */
type ChargeTermsClient = {
  from: (t: "sponsorships") => {
    select: (c: "charge_currency, charge_amount") => {
      eq: (
        c: "id",
        v: string,
      ) => {
        maybeSingle: () => PromiseLike<{
          data: { charge_currency: string | null; charge_amount: number | string | null } | null;
          error: { message: string; code?: string } | null;
        }>;
      };
    };
  };
};

async function readChargeTerms(
  supabase: unknown,
  sponsorshipId: string,
): Promise<{ ok: true; terms: { amount: number; currency: string } | null } | { ok: false }> {
  const { data, error } = await (supabase as ChargeTermsClient)
    .from("sponsorships")
    .select("charge_currency, charge_amount")
    .eq("id", sponsorshipId)
    .maybeSingle();
  if (error) {
    // 42703 (PostgreSQL) / PGRST204 (PostgREST): العمود غير موجود بعد.
    const missing = error.code === "42703" || error.code === "PGRST204";
    if (missing) return { ok: true, terms: null };
    console.error("[payments] تعذّرت قراءة شروط التحصيل", error.message);
    return { ok: false };
  }
  if (!data?.charge_currency) return { ok: true, terms: null };
  const amount = Number(data.charge_amount);
  if (!(amount > 0)) return { ok: false };
  return { ok: true, terms: { amount, currency: data.charge_currency } };
}

/** ما تحتاجه الواجهة لتعرف كيف تصف مسار الدفع، بلا كشف أي سرّ. */
export const getPaymentMode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { paymentMode, loadStoppedProviders } = await import("@/lib/payments");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const mode = paymentMode(await loadStoppedProviders(supabaseAdmin as never));
    const hold = await readHold(context.supabase);
    return {
      ...mode,
      // التعليق يُغلق المسار الإلكتروني مهما كان المزوّد مضبوطاً.
      online: mode.online && !hold.onHold,
      onHold: hold.onHold,
      holdReason: hold.reason,
    };
  });

const code2 = /* @__PURE__ */ z
  .string()
  .regex(/^[A-Za-z]{2}$/)
  .transform((v) => v.toUpperCase());
const methodId = /* @__PURE__ */ z.string().regex(/^[a-z][a-z0-9_]{1,30}$/);

/**
 * ما اختاره الكافل: دولته (صريحةً ثم المحفوظة) والمزوّد والطريقة من الطرق المعروضة له.
 * `allowManual` تعني أن الواجهة قالت له إن الدفع تحويلٌ يدوي: بدونها لا يُحوَّل إليه بصمت.
 */
const checkoutInput = /* @__PURE__ */ z.object({
  sponsorshipId: z.string().uuid(),
  payerCountry: code2.nullable().optional(),
  storedCountry: code2.nullable().optional(),
  provider: methodId.nullable().optional(),
  method: methodId.nullable().optional(),
  allowManual: z.boolean().optional(),
  /** الدولة التي عرضتها «أدفع من»: اقتراح الحافة لا يوجّه إلا إن كان هو المعروض. */
  shownCountry: code2.nullable().optional(),
  /** المقابل المحلي الذي عُرض بصفّ سعره (`ShownQuote`). */
  shownQuote: z
    .object({
      rateId: z.string().uuid(),
      currency: z.string().regex(/^[A-Z]{3}$/),
      amount: z.number().positive(),
    })
    .nullable()
    .optional(),
});

export const startCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => checkoutInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // ملكية الكفالة تُتحقَّق بعميل المستخدم، فتحرسها RLS لا شرط في الكود.
    const { data: sponsorship, error } = await supabase
      .from("sponsorships")
      .select("id, amount, currency, type, status, orphan_id, orphans(display_name, country_code)")
      .eq("id", data.sponsorshipId)
      .eq("sponsor_id", userId)
      .maybeSingle();

    if (error) return { ok: false as const, ...refuse("start_failed"), error: error.message };
    if (!sponsorship) return { ok: false as const, ...refuse("sponsorship_not_found") };
    // الدفع يبدأ الكفالة؛ المنتهية والجارية لا تنتظر جلسة دفع. ومن ربطها بعد مهلتها يتابعها باشتراكٍ جديد.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { childSupportRefusal, claimedLate, requestRefusal } =
      await import("@/lib/payments/support-open");
    const late =
      sponsorship.status === "paused" ? await claimedLate(supabaseAdmin, sponsorship.id) : null;
    if (late === "failed") return { ok: false as const, ...refuse("start_failed") };
    if (sponsorship.status !== "pending_payment" && !late) {
      const ended = sponsorship.status === "cancelled" || sponsorship.status === "completed";
      return {
        ok: false as const,
        ...refuse(ended ? "sponsorship_ended" : "sponsorship_not_due"),
      };
    }

    // من يتابع كفالته يسمع جملةً واحدة أيّاً كان المانع: ما يحدث في يومه، ومن يراسل. فلا يُعرف
    // منها أن على ملفّ الطفل شيئاً، ولا يُقال عن كفالته إنها جديدة.
    const orNotNow = (why: Refusal) => (late ? refuse("late_not_now", late.continue_by) : why);

    // تحديد المعدّل قبل أي عمل: إنشاء جلسات دفع بلا حدّ يُنشئ ضغطاً على
    // المزوّد ويُلوّث سجلّاته بجلسات مهجورة.
    const { hitRateLimit } = await import("@/lib/rate-limit");
    const verdict = await hitRateLimit("checkout", `u:${userId}`);
    if (!verdict.allowed) {
      return { ok: false as const, ...refuse("rate_limited") };
    }

    const { paymentProvider, providerById, CurrencyNotSupportedError, loadStoppedProviders } =
      await import("@/lib/payments");
    // الإيقاف الطارئ يُفرض هنا لا في الواجهة: مزوّدٌ موقوف لا يبدأ جلسةً جديدة.
    const stopped = await loadStoppedProviders(supabaseAdmin as never);

    // لا نقبض لطفلٍ مالاً لا نستطيع إرساله إلى جهته؛ والتحويل اليدوي مثل البطاقة.
    if (sponsorship.orphan_id) {
      const closed = await childSupportRefusal(supabaseAdmin, sponsorship.orphan_id);
      if (closed) return { ok: false as const, ...orNotNow(closed) };
      // ولا يُرسَل ليدفع لطفلٍ سبقه غيره إليه، ولو كانت له صفحةٌ مفتوحة من قبل. والمتأخّر طفلُه له.
      const taken = late ? null : await requestRefusal(supabaseAdmin, sponsorship.id);
      if (taken) return { ok: false as const, ...taken };
    }

    // ما يُحصَّل: المتّفق عليه بعملة الدفع إن اختار الكافل غير عملة الحاجة
    // (`charge_*`)، وإلا مبلغ الكفالة بعملتها كما كان.
    const read = await readChargeTerms(supabase, sponsorship.id);
    if (!read.ok) return { ok: false as const, ...refuse("start_failed") };
    const terms = read.terms;
    const charge = terms ?? {
      amount: Number(sponsorship.amount),
      currency: sponsorship.currency,
    };
    // الحدود يفرضها الخادم: مبلغٌ خارجها لا يبلغ المزوّد مهما كان مصدره.
    if (!Number.isFinite(charge.amount) || charge.amount < 5 || charge.amount > 100000) {
      return { ok: false as const, ...refuse("sponsorship_amount_range") };
    }

    // كفالةٌ شهرية لطفل لا تقلّ عن المبلغ الذي نشرته الإدارة لدولته بعملة التحصيل، ولا
    // تُحوَّل عملةٌ إلى أخرى. لا منشور = السلوك القديم. الكفالة القائمة لا تمرّ هنا، ومن يتابع
    // كفالته يمرّ بها إن غيّر ما اتّفقنا عليه حين دفع ضيفاً.
    if (sponsorship.type === "monthly" && sponsorship.orphan_id && !late?.agreed) {
      const country =
        (sponsorship.orphans as { country_code?: string | null } | null)?.country_code ?? null;
      const { untypedRpc } = await import("@/lib/rpc-call");
      const verdict = await untypedRpc(supabaseAdmin).rpc("sponsorship_amount_check", {
        _country: country,
        _currency: charge.currency,
        _amount: charge.amount,
      });
      if (verdict.error) return { ok: false as const, ...refuse("start_failed") };
      if (verdict.data === "below") return { ok: false as const, ...refuse("amount_below") };
      if (verdict.data === "above") return { ok: false as const, ...refuse("amount_fixed") };
      if (verdict.data === "currency") {
        return { ok: false as const, ...orNotNow(refuse("amount_currency")) };
      }
    }

    // توجيه الدفع يُعاد حلّه في الخادم لدولة الكافل (صريحة، فمحفوظة، فحسابه، فالحافة)
    // وعملة التحصيل والمبلغ والتكرار. المزوّد والطريقة يُقبلان فقط إن كانا بين المنشور؛
    // ولا تحويل صامت إلى اليدوي: يُقبل فقط إن نُشر لدولة الكافل وقالته له الواجهة.
    const { routedChoice } = await import("@/lib/payment-route-server");
    const headers = (await import("@tanstack/react-start/server")).getRequest().headers;
    const recurring = sponsorship.type === "monthly";
    const ask = (providerId: string, method: string | null, stored: string | null) =>
      routedChoice({
        headers,
        explicit: data.payerCountry ?? null,
        stored,
        // لا دولة في ملفّ الحساب بعد: يبقى الترتيب، والحافة بعده. ومن يتابع كفالته دولتُه التي دفع منها.
        account: late?.payer_country ?? null,
        shownCountry: data.shownCountry ?? null,
        amount: charge.amount,
        currency: charge.currency,
        recurring,
        audience: "account",
        stopped,
        provider: providerId,
        method,
      });
    // لا قائمةَ دولٍ في صفحة المتابعة: ما لا يُعرض لدولة هذا الجهاز يُسأل عنه لدولته التي دفع منها.
    const check = async (providerId: string, method: string | null) => {
      const here = await ask(providerId, method, data.storedCountry ?? null);
      return here.ok || !late ? here : ask(providerId, method, null);
    };
    let payerCode: string | null = null;
    let payerSource: string | null = null;
    const unavailable = {
      ok: false as const,
      ...orNotNow(refuse("method_not_offered")),
      unavailable: true as const,
    };

    // اختيارٌ صريح يُقبل أو يُرفض بلا بديل؛ واليدوي فقط إن نُشر وقالته الواجهة
    // (src/lib/checkout-route.ts، وكل فرعٍ مختبَر).
    const { pickCheckoutRoute } = await import("@/lib/checkout-route");
    const picked = await pickCheckoutRoute({
      provider: data.provider,
      method: data.method,
      allowManual: data.allowManual,
      defaultProvider: paymentProvider(stopped).id,
      known: (id) => Boolean(providerById(id)),
      check: async (id, method) => {
        const c = await check(id, method);
        if (c.ok) {
          payerCode = c.country;
          payerSource = c.source;
        }
        return c.ok ? { ok: true, option: c.option, version: c.version } : { ok: false };
      },
    });
    const pickedProvider = picked.ok ? providerById(picked.provider) : null;
    if (!picked.ok || !pickedProvider) return unavailable;
    // المتابعة اشتراكٌ يعود به الخصم الشهري؛ والتحويل اليدوي لا يعيده.
    if (late && pickedProvider.id === "manual") return unavailable;
    const provider = pickedProvider;
    const route = { method: picked.method, version: picked.version };
    // التحويل اليدوي يُطابَق بمبلغ الكفالة وعملتها؛ كفالةٌ اتُّفق على تحصيلها
    // بعملةٍ أخرى لا تُحوَّل يدوياً بمبلغٍ غير المتّفق عليه.
    if (terms && provider.id === "manual") {
      return {
        ok: false as const,
        ...refuse("manual_other_currency", terms.currency, sponsorship.currency),
      };
    }

    // التعليق يخصّ التحصيل الإلكتروني وحده: التحويل اليدوي تطابقه الإدارة
    // قبل التفعيل، فلا يُغلق بإغلاق المزوّد. والفحص هنا لا في الواجهة: زرّ
    // مخفيّ يُتجاوَز بطلب واحد.
    if (provider.id !== "manual") {
      const hold = await readHold(supabase);
      if (hold.onHold) {
        return {
          ok: false as const,
          ...orNotNow({ ...refuse("collection_held"), error: hold.reason }),
          onHold: true as const,
        };
      }
    }

    // المقابل المحلي كما عُرض للكافل يُتحقَّق قبل جلسة المزوّد: سعرٌ تغيّر يُرفض بالرقم
    // الجديد قبل أيّ خصم، وما لم يُعرض لا يُحفظ.
    const display = await (
      await import("@/lib/fx-snapshot.server")
    ).displaySnapshotFor(payerCode, charge.amount, charge.currency, data.shownQuote);
    if (!display.ok) return { ok: false as const, ...display.refusal, fxChanged: true as const };

    const { withPayments } = await import("@/integrations/supabase/types.extra");
    const admin = withPayments(supabaseAdmin);

    // مفتاح منع التكرار مشتقّ من الكفالة والشهر: ضغط الزر مرّتين في نفس
    // الشهر لا ينشئ دفعتين. والتحويل اليدوي بمفتاحٍ واحد لا يتبدّل بالشهر.
    const period = new Date().toISOString().slice(0, 7);
    const idempotencyKey =
      provider.id === "manual" ? `${sponsorship.id}:manual` : `${sponsorship.id}:${period}`;

    // الصفّ المعلّق قبل صفحة المزوّد: إدراجه يقفل الطفل ويرفض ما سبقه غيره ويحجز المكان، فلا
    // يخرج رابطٌ ولا بيانات بنكٍ لمالٍ يُردّ حين يصل (`hold_child_place`). ويُكتب بـservice_role:
    // سجلّ المدفوعات ممنوع على العميل عمداً (إصلاح C3)، وهذا المسار خادمي بعد التحقّق من الهوية.
    const { data: opened, error: paymentError } = await admin
      .from("sponsorship_payments")
      .insert({
        sponsorship_id: sponsorship.id,
        sponsor_id: userId,
        // الدفعة تحمل ما يُحصَّل فعلاً؛ والمقيَّد لحاجة الطفل يكتبه قيد التحصيل.
        amount: charge.amount,
        currency: charge.currency,
        status: "pending",
        provider: provider.id,
        // للتدقيق: الطريقة ونسخة القواعد المنشورة التي أجازت هذا التحصيل.
        route_method: route.method,
        route_version: route.version,
        // دولة الكافل ومصدرها (صريحة، محفوظة، حساب، اقتراح الحافة المعروض) للتدقيق.
        payer_country: payerCode,
        payer_country_source: payerSource,
        // المقابل بعملة بلد الكافل كما عُرض قبل الدفع: للإيصال وحده، لا يغيّر مبلغاً.
        ...display.columns,
        idempotency_key: idempotencyKey,
      })
      .select("id")
      .single();
    let pendingId = opened?.id;
    if (paymentError) {
      const refused = placeRefusal(paymentError);
      if (refused) return { ok: false as const, ...orNotNow(refused) };
      // 23505: لهذا الشهر صفّه المعلّق. صفحته تُعاد كما هي (APP-07)، وما لم يكتمل فتحه يُكمَل.
      const { data: existing, error: existingError } =
        paymentError.code === "23505"
          ? await admin
              .from("sponsorship_payments")
              .select("id, checkout_url")
              .eq("idempotency_key", idempotencyKey)
              .eq("status", "pending")
              .maybeSingle()
          : { data: null, error: paymentError };
      if (existingError || !existing) {
        console.error("[payments] تعذّر تسجيل الدفعة المعلّقة", existingError?.message);
        return { ok: false as const, ...refuse("start_failed") };
      }
      if (existing.checkout_url) {
        return {
          ok: true as const,
          checkoutUrl: existing.checkout_url,
          provider: provider.id,
          online: provider.id !== "manual",
        };
      }
      pendingId = existing.id;
    }
    // ما لم تُفتح صفحته لا يحجز الطفل على غيره.
    const undo = async () => {
      await admin
        .from("sponsorship_payments")
        .delete()
        .eq("id", pendingId!)
        .is("checkout_url", null);
    };

    // أصلٌ واحد للروابط المطلقة (ARC-12): PUBLIC_BASE_URL، و APP_ORIGIN احتياطاً.
    const { appBaseUrl } = await import("@/lib/env.server");
    const origin = appBaseUrl() ?? "";
    const orphanName =
      (sponsorship.orphans as { display_name?: string } | null)?.display_name ?? "يتيم";

    const { confirmedEmailOf } = await import("@/lib/confirmed-email.server");
    const customerEmail =
      provider.id === "manual" ? undefined : await confirmedEmailOf(supabaseAdmin, userId);
    let session;
    try {
      session = await provider.createCheckout({
        sponsorshipId: sponsorship.id,
        amount: charge.amount,
        currency: charge.currency,
        recurring: sponsorship.type === "monthly" && provider.supportsRecurring(),
        idempotencyKey,
        ...(customerEmail ? { customerEmail } : {}),
        description: `كفالة ${orphanName} — ${charge.currency} ${charge.amount}`,
        returnUrl: `${origin}/payment/return?s=${sponsorship.id}`,
        cancelUrl: `${origin}/dashboard?payment=cancelled`,
      });
    } catch (cause) {
      await undo();
      if (cause instanceof CurrencyNotSupportedError) {
        // APP-04: لا تُحصَّل كفالةٌ باليورو على منتجٍ بالدولار.
        return {
          ok: false as const,
          ...orNotNow(refuse("sponsorship_currency", charge.currency)),
        };
      }
      const message = cause instanceof Error ? cause.message : String(cause);
      console.error("[payments] تعذّر إنشاء جلسة الدفع", message);
      return { ok: false as const, ...refuse("start_failed") };
    }

    // الرابط لا يخرج قبل أن يُكتب على صفّه: لا صفّ، لا حجز.
    const { data: linked, error: linkError } = await admin
      .from("sponsorship_payments")
      .update({
        provider_checkout_id: session.providerCheckoutId,
        checkout_url: session.checkoutUrl,
      })
      .eq("id", pendingId!)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (!linked) {
      console.error("[payments] تعذّر ربط صفحة الدفع بصفّها", linkError?.message);
      return { ok: false as const, ...refuse("start_failed") };
    }

    return {
      ok: true as const,
      checkoutUrl: session.checkoutUrl,
      provider: provider.id,
      online: provider.id !== "manual",
    };
  });

type GuestRpc = {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string; details?: string | null } | null }>;
};

async function guestAdmin(): Promise<GuestRpc> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as GuestRpc;
}

/** رمز القاعدة ← سبب الرفض بجملته؛ ومنها مبلغ الكفالة المنشور (`sponsorship_amount_check`). */
export function childStartRefusal(code: string, details?: string | null): Refusal {
  const place = placeRefusal({ message: code, details });
  if (place) return place;
  if (code.includes("sponsorship_amount_below")) return refuse("amount_below");
  if (code.includes("sponsorship_amount_currency")) return refuse("amount_currency");
  if (code.includes("sponsorship_amount_fixed")) return refuse("amount_fixed");
  if (code.includes("country_not_ready")) return refuse("country_not_ready");
  if (code.includes("file_under_verification")) return refuse("child_under_verification");
  if (code.includes("guest_amount_cap")) return refuse("child_amount_cap");
  if (code.includes("amount_out_of_range")) return refuse("child_amount_low");
  if (code.includes("currency_not_payable")) return refuse("child_currency");
  if (code.includes("country_not_active")) return refuse("child_country_not_open");
  if (code.includes("target_not_found")) return refuse("child_not_found");
  return refuse("start_failed");
}

const childStartInput = /* @__PURE__ */ z
  .object({
    orphanId: z.string().uuid(),
    amount: z.number().int().min(5),
    currency: z.string().regex(/^[A-Z]{3}$/),
    device: z
      .string()
      .regex(/^[A-Za-z0-9_-]{16,64}$/)
      .optional(),
    provider: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
    method: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
    payerCountry: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    shownCountry: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    /** المقابل المحلي المعروض: يُثبَّت كما رآه الكافل أو يُرفض بالرقم الجديد قبل الخصم. */
    shownQuote: z
      .object({
        rateId: z.string().uuid(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        amount: z.number().positive(),
      })
      .nullable()
      .optional(),
    /** «هذا العطاء عن والدتي»: صلةٌ بلا اسم، تُحفظ قبل الدفع وتصحبه إلى الحساب بعد المطالبة. */
    dedication: z.enum(GIFT_RELATIONS).nullable().optional(),
  })
  .refine((v) => v.amount <= guestAmountCap(v.currency), {
    message: "guest_amount_cap",
    path: ["amount"],
  });

export type GuestChildStartResult =
  | { ok: true; checkoutUrl: string; guestId: string; token: string }
  | ({ ok: false; unavailable?: true } & Refusal);

/**
 * كفالة طفلٍ شهرية بلا حساب، الدفع أولاً (docs/design/guest-monthly-child.ar.md).
 *
 * الصفحة المفتوحة تحجز الطفل حين تُربط بها (`attach_guest_checkout`)، قبل أن يخرج رابطها، ثم
 * يحجزه الدفع (`record_guest_payment`). الطريقة تُقبل فقط إن كانت منشورةً لدولة الدافع وتدعم
 * التكرار؛ لا تحويل يدوي للضيف ولا تراجع إلى مسارٍ آخر، والمبلغ لا يُحوَّل.
 * لا يعود إلى المتصفّح معرّف الطفل ولا اسمه: البلد يكفي حتى المطالبة.
 */
export const startGuestChildCheckout = createServerFn({ method: "POST" })
  .validator((input: unknown) => childStartInput.parse(input))
  .handler(async ({ data }): Promise<GuestChildStartResult> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const request = getRequest();
    const { guestHolder, guestIdentities, hitAll } = await import("@/lib/rate-limit");
    const verdict = await hitAll("guest_checkout", await guestIdentities(request, data.device));
    if (!verdict.allowed) {
      return { ok: false, ...refuse("rate_limited") };
    }

    const { providerById, loadStoppedProviders } = await import("@/lib/payments");
    const db = await guestAdmin();
    const stopped = await loadStoppedProviders(db as never);
    const { routedChoice } = await import("@/lib/payment-route-server");
    const routed = await routedChoice({
      headers: request.headers,
      explicit: data.payerCountry ?? null,
      shownCountry: data.shownCountry ?? null,
      amount: data.amount,
      currency: data.currency,
      recurring: true,
      audience: "guest",
      stopped,
      provider: data.provider,
      method: data.method,
    });
    const provider = routed.ok ? providerById(routed.option.provider) : null;
    if (
      !routed.ok ||
      !provider ||
      provider.id === "manual" ||
      !provider.supportsRecurring() ||
      !provider.supportsCurrency?.(data.currency, true)
    ) {
      return { ok: false, ...refuse("no_recurring_route"), unavailable: true };
    }

    const hold = await db.rpc("payment_hold_state");
    const held = (hold.data as { payments_on_hold?: boolean } | null)?.payments_on_hold ?? true;
    if (hold.error || held) {
      return { ok: false, unavailable: true, ...refuse("child_on_hold") };
    }

    const { displaySnapshotFor } = await import("@/lib/fx-snapshot.server");
    const display = await displaySnapshotFor(
      routed.country,
      data.amount,
      data.currency,
      data.shownQuote,
    );
    if (!display.ok) return { ok: false, ...display.refusal };

    const { generateClaimToken, hashClaimToken } = await import("@/lib/claim-token");
    const token = generateClaimToken();
    const created = await db.rpc("create_guest_child_support", {
      _orphan: data.orphanId,
      _amount: data.amount,
      _currency: data.currency,
      _token_hash: await hashClaimToken(token),
      _ip_hash: await guestHolder(request, data.device),
      _payer_country: routed.country,
      _payer_country_source: routed.source,
    });
    if (created.error || typeof created.data !== "string") {
      return {
        ok: false,
        ...childStartRefusal(created.error?.message ?? "", created.error?.details),
      };
    }
    const guestId = created.data;
    const { saveGuestDedication } = await import("@/lib/gift-dedication.server");
    await saveGuestDedication(db, guestId, data.dedication);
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
        recurring: true,
        idempotencyKey: `guest:${guestId}:${new Date().toISOString().slice(0, 7)}`,
        // لا اسم طفلٍ لدى المزوّد ولا في إيصاله.
        description: `كفالة شهرية: ${data.currency} ${data.amount}`,
        returnUrl: `${origin}/support/thanks?g=${guestId}`,
        cancelUrl: `${origin}/support?payment=cancelled`,
      });
    } catch (cause) {
      const { logServerError } = await import("@/lib/server-log");
      logServerError("guest_child_checkout.create", cause, {});
      return { ok: false, ...refuse("start_failed") };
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
      logServerError("guest_child_checkout.attach", attached.error.message, {});
      // بلا مزوّدٍ ومسارٍ مخزّنين على الدعم لا نسلّم رابط الدفع: إغلاقٌ آمن. ومن سبقه غيره يُقال له.
      const taken = placeRefusal(attached.error);
      return { ok: false, ...(taken ?? refuse("start_failed")) };
    }
    return { ok: true, checkoutUrl: session.checkoutUrl, guestId, token };
  });
