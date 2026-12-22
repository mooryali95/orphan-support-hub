import { createHmac, timingSafeEqual } from "node:crypto";

import {
  CurrencyNotSupportedError,
  ProviderNotReadyError,
  type CancelMode,
  type CheckoutCustomer,
  type CheckoutRequest,
  type CheckoutSession,
  type PaymentEvent,
  type PaymentEventKind,
  type PaymentProvider,
  SUBSCRIPTION_STATUSES,
  type SubscriptionSnapshot,
} from "./types";

/**
 * محوّل Creem — كل ما يخصّ المزوّد محصور هنا.
 *
 * مصدر هذا الملفّ هو حزمة `creem` الرسمية على npm (الإصدار 1.6.0): قرأتُ
 * تعريفات الأنواع فيها بدل الاعتماد على أمثلة مكتوبة بخطّ اليد، فالأنواع
 * مولَّدة من مواصفة OpenAPI الخاصة بالمزوّد فهي أدقّ ما يُتاح خارج الوثائق.
 *
 * قيدان يحكمان التصميم كلّه:
 *
 *  1. الدفع لدى Creem مربوط بـ«منتج» لا بمبلغ حرّ. لا يمكن أن تقول
 *     «حصّل 80 دولاراً»، بل «حصّل منتج X بعدد Y وحدة».
 *  2. الحقل الوحيد الذي يقبل مبلغاً حرّاً — `custom_price` — لا يعمل إلا
 *     مع منتجات الدفعة الواحدة، وهذا نصّ المزوّد حرفياً:
 *     «Only supported for one-time payment products».
 *
 * والكفالة شهرية متكرّرة بمبلغ يختاره الكافل، فهي تقع في التقاطع الذي
 * لا يغطّيه `custom_price`. فالحلّ: منتج متكرّر واحد سعر وحدته دولار
 * واحد شهرياً، و`units` هو المبلغ بالدولار. كفالة بـ80 دولاراً = 80 وحدة.
 * والوحدات تضرب السعر — وهذا موثَّق في وصف `custom_price` نفسه:
 * «the amount is per unit: with `units: 3` and `custom_price: 1500` the
 * customer pays 4500».
 *
 * ولأن الدفعة الواحدة لا تعاني هذا القيد، تستعمل `custom_price` مباشرة
 * بمنتج منفصل، فتُقبل المبالغ الكسرية فيها دون تدوير.
 */

const ENV = {
  apiKey: "CREEM_API_KEY",
  webhookSecret: "CREEM_WEBHOOK_SECRET",
  productMonthly: "CREEM_PRODUCT_MONTHLY",
  productOnetime: "CREEM_PRODUCT_ONETIME",
  /** عملة المنتجين أعلاه كما سُعّرا في لوحة Creem (الافتراض USD). */
  productCurrency: "CREEM_PRODUCT_CURRENCY",
} as const;

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : undefined;
}

/**
 * المنتج الذي يحصّل بعملة الكفالة (APP-04).
 *
 * منتج Creem مسعّرٌ بعملةٍ واحدة، و`units` تضرب سعره: كفالةٌ بـ40 يورو على
 * منتجٍ بدولار واحد كانت تُحصَّل 40 دولاراً. فالعملة تُطابَق صراحةً:
 * `CREEM_PRODUCT_MONTHLY_EUR` منتجٌ بيورو واحد، وإلا فالمنتج العامّ إن
 * كانت عملته (`CREEM_PRODUCT_CURRENCY`) هي عملة الكفالة — وإلا رُفض الدفع.
 */
function productFor(kind: "MONTHLY" | "ONETIME", currency: string): string {
  const cur = currency.trim().toUpperCase();
  const specific = env(`CREEM_PRODUCT_${kind}_${cur}`);
  if (specific) return specific;
  const general = env(kind === "MONTHLY" ? ENV.productMonthly : ENV.productOnetime);
  const generalCurrency = (env(ENV.productCurrency) ?? "USD").toUpperCase();
  if (general && generalCurrency === cur) return general;
  if (!general) {
    throw new ProviderNotReadyError(kind === "MONTHLY" ? ENV.productMonthly : ENV.productOnetime);
  }
  throw new CurrencyNotSupportedError(cur);
}

/**
 * البيئة تُشتقّ من المفتاح لا من متغيّر مستقلّ.
 *
 * Creem يرفض مفتاح الاختبار على نطاق الإنتاج والعكس، ومتغيّر منفصل يعني
 * احتمال تناقضه مع المفتاح — وهو أسوأ أنواع الأعطال: إعداد يبدو سليماً
 * ويفشل عند أول دفعة حقيقية. الاشتقاق يجعل التناقض مستحيلاً.
 */
function baseUrl(apiKey: string): string {
  return apiKey.startsWith("creem_test_") ? "https://test-api.creem.io" : "https://api.creem.io";
}

const SIGNATURE_HEADER = "creem-signature";

/**
 * خريطة أحداث Creem إلى مفردات المنصّة.
 *
 * الأحداث التي يرسلها Creem ليست كلها مالية: منها ما يصف انتقالاً في دورة
 * حياة الاشتراك فقط. `subscription.active` ليس دفعة (الدفع `subscription.paid`)،
 * بل خبرٌ أن الاشتراك جارٍ. وما لا يقابله فعل هنا يُترك خارج
 * الخريطة عمداً فيصير `unknown`، ويُسجَّل ويُعتمَد استلامه دون تطبيق —
 * لا يُرفض. فرفضه يعني إعادة إرسال لا تنتهي من المزوّد.
 */
const EVENT_KIND: Record<string, PaymentEventKind> = {
  "checkout.completed": "payment.succeeded",
  "subscription.paid": "subscription.charged",
  "subscription.canceled": "subscription.cancelled",
  "subscription.expired": "subscription.cancelled",
  "subscription.unpaid": "payment.failed",
  "subscription.past_due": "payment.failed",
  "subscription.paused": "subscription.paused",
  "subscription.active": "subscription.resumed",
  "subscription.scheduled_cancel": "subscription.ending",
  "refund.created": "payment.refunded",
  "dispute.created": "payment.disputed",
};

type Json = Record<string, unknown>;

function obj(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

/** حقول Creem تأتي أحياناً كمعرّف نصّي وأحياناً ككائن كامل. */
function idOf(value: unknown): string | null {
  if (typeof value === "string") return value || null;
  const o = obj(value);
  return o && typeof o["id"] === "string" ? (o["id"] as string) : null;
}

/** العميل كما يعيده Creem: معرّفٌ نصّي، أو كائنٌ فيه البريد. */
function customerOf(value: unknown): { id: string | null; email: string | null } | null {
  if (typeof value === "string") return value ? { id: value, email: null } : null;
  const o = obj(value);
  if (!o) return null;
  const email = typeof o["email"] === "string" ? o["email"].trim().toLowerCase() : "";
  return { id: idOf(o), email: email || null };
}

/** Creem يتعامل بالسنتات؛ القاعدة تخزّن بالوحدة الكبرى. */
function fromCents(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value / 100 : null;
}

/** تاريخ Creem نصٌّ ISO؛ ما لا يُقرأ يُعدّ غائباً بدل أن يُفشل الحدث. */
function isoOf(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

function statusOf(value: unknown): string | null {
  return typeof value === "string" && (SUBSCRIPTION_STATUSES as readonly string[]).includes(value)
    ? value
    : null;
}

/** الخصم التالي: موعده الصريح، وإلا آخر الدورة الحالية. */
function nextChargeOf(subscription: Json | null): string | null {
  return (
    isoOf(subscription?.["next_transaction_date"]) ??
    isoOf(subscription?.["current_period_end_date"])
  );
}

/** لا يُفتح للكافل إلا رابطٌ آمن على نطاق Creem نفسه. */
function portalUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const own = host === "creem.io" || host.endsWith(".creem.io");
    return url.protocol === "https:" && own && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

async function call(path: string, init: RequestInit): Promise<Json> {
  const apiKey = env(ENV.apiKey);
  if (!apiKey) throw new ProviderNotReadyError(ENV.apiKey);

  const res = await fetch(`${baseUrl(apiKey)}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();
  if (!res.ok) {
    // نصّ الخطأ يُمرَّر كما هو: رسالة Creem أدقّ من أي إعادة صياغة.
    throw new Error(`Creem ${res.status}: ${text.slice(0, 500)}`);
  }
  return (text ? JSON.parse(text) : {}) as Json;
}

export const creemProvider: PaymentProvider = {
  id: "creem",

  capabilities() {
    return {
      hostedOnly: true,
      recurring: "native",
      testOnly: false,
      secretNames: [ENV.apiKey, ENV.webhookSecret, ENV.productMonthly, ENV.productOnetime],
      portal: true,
      pause: true,
    };
  },

  isConfigured() {
    // المنتج المتكرّر شرط: بدونه لا كفالة شهرية، وهي جوهر المنصّة.
    return Boolean(env(ENV.apiKey) && env(ENV.webhookSecret) && env(ENV.productMonthly));
  },

  supportsRecurring() {
    return true;
  },

  supportsCurrency(currency: string, recurring: boolean) {
    try {
      productFor(recurring ? "MONTHLY" : "ONETIME", currency);
      return true;
    } catch {
      return false;
    }
  },

  async createCheckout(req: CheckoutRequest): Promise<CheckoutSession> {
    const body: Json = {
      request_id: req.idempotencyKey,
      success_url: req.returnUrl,
      // المرجع الوحيد الذي يربط دفعة المزوّد بعقد الكفالة عندنا. Creem
      // يعيد `metadata` في كل حدث لاحق، فبها يُعرَف صاحب الدفعة.
      // والضيف بلا عقد: مرجعه دعمه المستقلّ، و`kind` يفرّعه في الـwebhook.
      metadata: req.guestSupportId
        ? { guest_support_id: req.guestSupportId, kind: "guest" }
        : { sponsorship_id: req.sponsorshipId },
    };
    if (!req.guestSupportId && !req.sponsorshipId) throw new Error("جلسة دفعٍ بلا مرجع");

    if (req.recurring) {
      const product = productFor("MONTHLY", req.currency);
      // الوحدات أعدادٌ صحيحة: مبلغٌ كسريّ لا يُدوَّر صامتاً إلى مبلغٍ آخر.
      if (!Number.isInteger(req.amount)) {
        throw new Error("الكفالة الشهرية بمبلغٍ صحيح بلا كسور");
      }
      const units = req.amount;
      if (units < 1) {
        throw new Error("الكفالة الشهرية لا تقلّ عن وحدة واحدة");
      }
      body["product_id"] = product;
      body["units"] = units;
    } else {
      const product = productFor("ONETIME", req.currency);
      const cents = Math.round(req.amount * 100);
      // الحدّ الأدنى عند Creem وحدة كاملة من العملة.
      if (cents < 100) throw new Error("أقل مبلغ مقبول وحدة واحدة من العملة");
      body["product_id"] = product;
      body["units"] = 1;
      body["custom_price"] = cents;
    }

    const res = await call("/v1/checkouts", { method: "POST", body: JSON.stringify(body) });

    const checkoutUrl = res["checkout_url"];
    if (typeof checkoutUrl !== "string" || !checkoutUrl) {
      throw new Error("Creem لم يُعِد checkout_url");
    }

    const subscriptionId = idOf(res["subscription"]);
    return {
      providerCheckoutId: String(res["id"] ?? ""),
      checkoutUrl,
      ...(subscriptionId ? { providerSubscriptionId: subscriptionId } : {}),
    };
  },

  verifyWebhook(rawBody: string, headers: Headers): boolean {
    const secret = env(ENV.webhookSecret);
    if (!secret) return false;

    const received = headers.get(SIGNATURE_HEADER);
    if (!received) return false;

    const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

    // المقارنة ثابتة الزمن: المقارنة النصّية العادية تُسرّب طول البادئة
    // الصحيحة عبر زمن التنفيذ، فيُبنى التوقيع حرفاً حرفاً.
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(received.trim(), "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  },

  parseEvent(rawBody: string): PaymentEvent {
    const root = obj(JSON.parse(rawBody));
    if (!root) throw new Error("حمولة Creem ليست كائناً");

    // المزوّد يرسل `eventType` بالسنام لا `event_type`، خلافاً لبقية
    // حقوله المنخفضة الشرطة (`created_at`). هذا مثبَّت في أنواع الحزمة.
    const type = String(root["eventType"] ?? "");
    const kind = EVENT_KIND[type] ?? "unknown";

    const payload = obj(root["object"]) ?? {};
    const subscription = obj(payload["subscription"]);
    // المال: «transaction» في الردّ والمنازعة، و«order» في إتمام الدفع،
    // و«last_transaction» في التجديد.
    const transaction = obj(payload["transaction"]) ?? obj(payload["last_transaction"]);
    const order = obj(payload["order"]) ?? transaction;

    // `metadata` تكون على الحمولة نفسها في أحداث الاشتراك، وعلى جلسة
    // الدفع في checkout.completed.
    const metadata =
      obj(payload["metadata"]) ?? obj(subscription?.["metadata"]) ?? obj(order?.["metadata"]) ?? {};

    const sponsorshipId =
      typeof metadata["sponsorship_id"] === "string"
        ? (metadata["sponsorship_id"] as string)
        : null;

    // في أحداث الاشتراك تكون الحمولة هي الاشتراك ذاته؛ وفي إتمام الدفع
    // يكون الاشتراك حقلاً بداخلها.
    const isSubscription = type.startsWith("subscription.");
    const providerSubscriptionId = isSubscription
      ? (idOf(payload["id"]) ?? null)
      : idOf(payload["subscription"]);

    // مرجعٌ واحد لكلّ دفعة: معرّف المعاملة (tran_) في كلّ حدثٍ يحملها، فإتمامُ الدفع
    // والتجديدُ عن الخصم نفسه يحملان المرجع نفسه. ومعرّف الطلب (ord_) اسمٌ ثانٍ لها،
    // تُطابَق به الدفعات التي قُيّدت قبل ذلك.
    const transactionId =
      idOf(payload["transaction"]) ??
      idOf(payload["last_transaction"]) ??
      idOf(obj(payload["order"])?.["transaction"]);
    const orderId = idOf(payload["order"]) ?? idOf(transaction?.["order"]);
    // أحداث الحال (إيقاف، إنهاء، تعثّر) تعيد أحياناً آخر دفعةٍ نجحت: ليست مال هذا الحدث،
    // فلا يؤخذ منها مبلغٌ ولا مرجع.
    const ownsMoney =
      !isSubscription || type === "subscription.paid" || transaction?.["status"] !== "paid";

    const createdAt = root["created_at"];
    const guestSupportId =
      metadata["kind"] === "guest" && typeof metadata["guest_support_id"] === "string"
        ? (metadata["guest_support_id"] as string)
        : null;
    const customer = customerOf(payload["customer"]) ?? customerOf(subscription?.["customer"]);

    return {
      providerEventId: String(root["id"] ?? ""),
      kind,
      sponsorshipId,
      guestSupportId,
      payerEmail: customer?.email ?? null,
      providerCustomerId: customer?.id ?? null,
      // جلسة الدفع حين يذكرها الحدث وحدها: التجديد لا جلسة له، فلا يُعطى مرجعاً غيرها.
      providerCheckoutId:
        type === "checkout.completed" ? idOf(payload["id"]) : idOf(payload["checkout"]),
      providerPaymentId: ownsMoney ? (transactionId ?? orderId) : null,
      providerPaymentAlias: ownsMoney && transactionId ? orderId : null,
      providerSubscriptionId,
      amount: ownsMoney ? fromCents(order?.["amount"]) : null,
      currency:
        ownsMoney && typeof order?.["currency"] === "string" ? (order["currency"] as string) : null,
      // الردّ الجزئيّ لا يُلغي الدعم: مبلغ الردّ نفسه لا مبلغ المعاملة.
      refundedAmount: kind === "payment.refunded" ? fromCents(payload["refund_amount"]) : null,
      failureReason:
        typeof payload["status"] === "string" && kind === "payment.failed"
          ? (payload["status"] as string)
          : null,
      occurredAt: typeof createdAt === "number" ? new Date(createdAt).toISOString() : null,
      // الردّ والمنازعة يحملان الاشتراك أيضاً، لكنهما ليسا خبراً عن حاله.
      // واسم الحدث أصدق من حقله: `subscription.expired` الموثَّق يحمل status = active.
      providerSubscriptionStatus: isSubscription
        ? (statusOf(type.slice("subscription.".length)) ?? statusOf(payload["status"]))
        : type === "checkout.completed"
          ? statusOf(subscription?.["status"])
          : null,
      effectiveAt:
        kind === "subscription.ending" ? isoOf(payload["current_period_end_date"]) : null,
      nextChargeAt: isSubscription ? nextChargeOf(payload) : null,
    };
  },

  async lookupCheckout(providerCheckoutId: string): Promise<CheckoutCustomer> {
    const res = await call(`/v1/checkouts?checkout_id=${encodeURIComponent(providerCheckoutId)}`, {
      method: "GET",
    });
    const customer = customerOf(res["customer"]);
    return {
      email: customer?.email ?? null,
      customerId: customer?.id ?? null,
      subscriptionId: idOf(res["subscription"]),
    };
  },

  /**
   * `scheduled` يُبقي الاشتراك حتى آخر الدورة المدفوعة ثم يُنهيه (فيصل
   * `subscription.canceled` حينها)، و`immediate` يُنهيه الآن. الإلغاء
   * المكرّر لاشتراكٍ مُلغى يُعدّ نجاحاً: المقصود أن لا يُحصَّل، وقد تحقّق.
   */
  async cancelSubscription(providerSubscriptionId: string, mode: CancelMode = "immediate") {
    try {
      await call(`/v1/subscriptions/${encodeURIComponent(providerSubscriptionId)}/cancel`, {
        method: "POST",
        body: JSON.stringify({ mode }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        /already (been )?cancel|canceled|cancelled/i.test(message) &&
        /Creem 4\d\d/.test(message)
      ) {
        return;
      }
      throw error;
    }
  },

  /** رابط صفحة العميل على هذا الاشتراك. لا يُسجَّل ولا يُذكر في خطأ. */
  async billingPortalLink({ customerId, subscriptionId }) {
    const res = await call("/v1/customers/billing", {
      method: "POST",
      body: JSON.stringify({ customer_id: customerId, subscription_id: subscriptionId }),
    });
    const url = portalUrl(res["customer_portal_link"]);
    if (!url) throw new Error("Creem لم يُعِد رابط صفحةٍ على نطاقه");
    return { url };
  },

  async subscriptionSnapshot(providerSubscriptionId: string): Promise<SubscriptionSnapshot> {
    const res = await call(
      `/v1/subscriptions?subscription_id=${encodeURIComponent(providerSubscriptionId)}`,
      { method: "GET" },
    );
    const status = statusOf(res["status"]);
    if (!status) throw new Error("Creem لم يُعِد حال الاشتراك");
    return {
      status,
      customerId: customerOf(res["customer"])?.id ?? null,
      nextChargeAt: nextChargeOf(res),
    };
  },

  async pauseSubscription(providerSubscriptionId: string) {
    await call(`/v1/subscriptions/${encodeURIComponent(providerSubscriptionId)}/pause`, {
      method: "POST",
    });
  },

  async resumeSubscription(providerSubscriptionId: string) {
    await call(`/v1/subscriptions/${encodeURIComponent(providerSubscriptionId)}/resume`, {
      method: "POST",
    });
  },
};
