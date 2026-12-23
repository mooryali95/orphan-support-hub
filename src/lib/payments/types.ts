/**
 * منفذ الدفع — العقد الذي يفصل منطق المنصّة عن أي مزوّد.
 *
 * قيمته ظهرت عملياً: بُني النظام أولاً على افتراض أن المزوّد «كريم»
 * (Careem)، ثم تبيّن أنه «Creem» — شركة أخرى تماماً بواجهة مختلفة كلياً.
 * ولأن كل ما يخصّ المزوّد كان محصوراً في محوّل واحد، لم يتجاوز أثر
 * التبديل استبدال ملفّ المحوّل: لا مسار ولا جدول ولا شاشة تغيّرت.
 */

export type Money = {
  /** بالوحدة الكبرى (دولار لا سنت) — كما تخزّنه القاعدة NUMERIC. */
  amount: number;
  currency: string;
};

export type CheckoutRequest = Money & {
  /** عقد الكفالة لمن سجّل دخوله؛ أو دعم الضيف (`guestSupportId`) — واحدٌ منهما. */
  sponsorshipId?: string | undefined;
  /** دعمٌ بلا حساب (`guest_supports`): يُربط بالحدث عبر metadata.kind = "guest". */
  guestSupportId?: string | undefined;
  /** يمنع ازدواج الدفعة عند إعادة إرسال الطلب. */
  idempotencyKey: string;
  /** شهرية متكرّرة أم دفعة واحدة. */
  recurring: boolean;
  /** بريد الحساب المؤكَّد لمن سجّل دخوله: يُملأ به نموذج المزوّد، فيبقى العميل صاحبَ الحساب. */
  customerEmail?: string | undefined;
  description: string;
  returnUrl: string;
  cancelUrl: string;
};

export type CheckoutSession = {
  /** معرّف الجلسة لدى المزوّد. */
  providerCheckoutId: string;
  /** العنوان الذي يُحوَّل إليه الكافل لإتمام الدفع. */
  checkoutUrl: string;
  /** يُملأ حين ينشئ المزوّد اشتراكاً متكرّراً. */
  providerSubscriptionId?: string | undefined;
};

/** الأحداث التي تعني شيئاً للمنصّة، مستقلةً عن تسمية المزوّد لها. */
export type PaymentEventKind =
  | "payment.succeeded"
  | "payment.failed"
  | "payment.refunded"
  | "payment.disputed"
  | "subscription.charged"
  | "subscription.cancelled"
  | "subscription.paused"
  /** عاد الاشتراك جارياً لدى المزوّد (بعد إيقافٍ أو تعثّرٍ أو تراجعٍ عن إلغاء). */
  | "subscription.resumed"
  /** أُلغي من صفحة المزوّد وينتهي آخر المدّة المدفوعة (`effectiveAt`). */
  | "subscription.ending"
  /** حدث معروف للمزوّد لا فعل له عندنا: يُسجَّل ويُعتمَد استلامه. */
  | "unknown";

export type PaymentEvent = {
  /** معرّف الحدث لدى المزوّد — مفتاح منع تكرار المعالجة. */
  providerEventId: string;
  kind: PaymentEventKind;
  sponsorshipId: string | null;
  /** دعم ضيفٍ بلا حساب (metadata.kind = "guest")؛ null لغيره. */
  guestSupportId?: string | null;
  /** بريد الدافع كما أعاده المزوّد من الخادم — لا ما كتبه أحدٌ في نموذج. */
  payerEmail?: string | null;
  /** محا الدافع بياناته فزالت هويّته من الحمولة المحفوظة: لا يُسأل عنها المزوّد، والدفعة تُقيَّد بلا بريد. */
  payerErased?: boolean;
  providerCustomerId?: string | null;
  providerCheckoutId: string | null;
  /**
   * معرّف المعاملة التي حرّكت المال فعلاً لدى المزوّد (الطلب/الحركة).
   * يُربط به رقم الفاتورة عندنا، ويُطابَق به الردّ والمنازعة.
   */
  providerPaymentId: string | null;
  /**
   * مرجعٌ ثانٍ للمعاملة نفسها (معرّف الطلب): دفعاتٌ قديمة قُيّدت به، فيُطابَق به ما لا
   * يُعثر عليه بمعرّف المعاملة (`provider_payment_ref`). لا يُقيَّد به جديد.
   */
  providerPaymentAlias?: string | null;
  providerSubscriptionId: string | null;
  amount: number | null;
  currency: string | null;
  /**
   * ما خُصم من الدافع بعملته هو، حين تختلف عن عملة المنتج: `amount` عندها مبلغ المنتج
   * المتّفق عليه، ويُرفع هذا الرقم للمراجعة ولا يُقيَّد.
   */
  payerAmount?: number | null;
  payerCurrency?: string | null;
  /** بداية المدّة التي دفعها الخصم، أو المستحقّة في الفشل: شهرُه شهرُها لا شهر وصوله. */
  periodStart?: string | null;
  /** مبلغ الردّ في `payment.refunded` (الوحدة الكبرى)؛ null = غير معروف فيُعدّ كاملاً. */
  refundedAmount?: number | null;
  /** عملة `refundedAmount`: ما لم تكن عملة الدفعة رُفع الردّ للإدارة ولم يُطبَّق. */
  refundedCurrency?: string | null;
  /** معرّف الردّ أو المنازعة نفسه: إعادة الإرسال بيد المزوّد تحمل معرّف حدثٍ جديداً له. */
  providerRefundId?: string | null;
  failureReason: string | null;
  /** التوقيت كما يذكره المزوّد، أو null فيُستخدم وقت الاستقبال. */
  occurredAt: string | null;
  /** حال الاشتراك لدى المزوّد كما يذكرها الحدث، بمفردات `sponsorship_billing`. */
  providerSubscriptionStatus?: string | null;
  /** متى يسري الإنهاء (`subscription.ending`). */
  effectiveAt?: string | null;
  /** موعد الخصم التالي كما يذكره المزوّد. */
  nextChargeAt?: string | null;
};

/** أحوال الاشتراك التي تُحفظ (قيد `sponsorship_billing.provider_status`). */
export const SUBSCRIPTION_STATUSES = [
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "paused",
  "scheduled_cancel",
  "canceled",
  "expired",
] as const;

export type SubscriptionSnapshot = {
  status: string;
  customerId: string | null;
  /** بريد العميل لدى المزوّد: صفحة البطاقة لا تُفتح إلا إن كان بريد الحساب. */
  customerEmail: string | null;
  nextChargeAt: string | null;
};

/** وضع الحساب لدى المزوّد: مفاتيح الاختبار ومفاتيح المال الحقيقي منفصلة دائماً. */
export type PaymentEnv = "test" | "live";

/** ما يقدر عليه المحوّل، ثابتٌ في الكود لا في القاعدة (docs/design/payment-routing.ar.md). */
export type ProviderCapabilities = {
  /** صفحة دفعٍ مستضافة لدى المزوّد وحدها: لا يمرّ رقم بطاقة بخوادمنا. */
  hostedOnly: boolean;
  /** `native` اشتراكٌ يديره المزوّد، و`none` دفعةٌ واحدة فقط. */
  recurring: "native" | "token" | "none";
  /** للاختبار وحده: لا يُوجَّه إليه مالٌ حقيقي (قيدٌ في `payment_routes` أيضاً). */
  testOnly: boolean;
  /** أسماء متغيّرات البيئة التي يحتاجها، لا قيمها: تعرضها اللوحة «مضبوط» أو «ناقص». */
  secretNames: readonly string[];
  /** للمزوّد صفحةٌ يغيّر فيها الكافل بطاقته بنفسه (`billingPortalLink`). */
  portal: boolean;
  /** يوقف المزوّد الخصم التالي ويستأنفه (`pauseSubscription` و`resumeSubscription`). */
  pause: boolean;
};

export interface PaymentProvider {
  readonly id: string;
  /** اختياري للتوافق: ما لا يصرّح به يُعامل محوّلاً مستضافاً بلا أسرار معروفة. */
  capabilities?(): ProviderCapabilities;
  /** false يعني أن الأسرار ناقصة، فتُخفى أزرار الدفع بدل أن تفشل. */
  isConfigured(): boolean;
  /** هل يدير المزوّد التحصيل الشهري بنفسه. */
  supportsRecurring(): boolean;

  /**
   * هل يحصّل المزوّد بهذه العملة (شهرياً أو لمرّة)؟ يُسأل قبل عرض العملة على
   * الكافل، فلا يختار ما يُرفض عند الدفع. التحويل اليدوي يُطابَق بعملة الحاجة
   * وحدها، فلا يُعرَّف له.
   */
  supportsCurrency?(currency: string, recurring: boolean): boolean;

  createCheckout(req: CheckoutRequest): Promise<CheckoutSession>;

  /**
   * التحقّق من توقيع الـwebhook قبل أي قراءة للحمولة.
   * إرجاع false يعني رفض الطلب — لا محاولة تفسير.
   */
  verifyWebhook(rawBody: string, headers: Headers): boolean;

  parseEvent(rawBody: string): PaymentEvent;

  /**
   * يقرأ جلسة الدفع من المزوّد مباشرةً (حين يصل الحدث بلا بريد الدافع).
   * اختياري: التحويل اليدوي لا جلسة له.
   */
  lookupCheckout?(providerCheckoutId: string): Promise<CheckoutCustomer>;

  /**
   * يُنهي الاشتراك لدى المزوّد. `scheduled` = عند نهاية الدورة المدفوعة
   * (إلغاء الكافل)، و`immediate` = الآن (خروج الطفل، أو تحصيلٌ بعد الانتهاء).
   */
  cancelSubscription(providerSubscriptionId: string, mode?: CancelMode): Promise<void>;

  /**
   * رابطٌ قصير العمر لصفحة المزوّد التي تُغيَّر فيها البطاقة. يُطلب عند كلّ ضغطة، ولا
   * يُحفظ ولا يُسجَّل، ولا يعود إلا لصاحب الكفالة. مطلوبٌ حين تكون `portal` صحيحة.
   */
  billingPortalLink?(input: {
    customerId: string;
    subscriptionId: string;
  }): Promise<{ url: string }>;

  /** حال الاشتراك من المزوّد مباشرةً، حين لا نعرف عميله. */
  subscriptionSnapshot?(providerSubscriptionId: string): Promise<SubscriptionSnapshot>;

  /** يوقف الخصم التالي بلا إلغاء. مطلوبٌ حين تكون `pause` صحيحة. */
  pauseSubscription?(providerSubscriptionId: string): Promise<void>;

  /** يعيد الخصم بعد الإيقاف. مطلوبٌ حين تكون `pause` صحيحة. */
  resumeSubscription?(providerSubscriptionId: string): Promise<void>;
}

export type CheckoutCustomer = {
  email: string | null;
  customerId: string | null;
  subscriptionId: string | null;
};

export type CancelMode = "scheduled" | "immediate";

/** المزوّد لا يحصّل بهذه العملة: يُرفض الدفع بدل تحصيلها بعملةٍ أخرى (APP-04). */
export class CurrencyNotSupportedError extends Error {
  constructor(readonly currency: string) {
    super(`مزوّد الدفع لا يحصّل بعملة ${currency}`);
    this.name = "CurrencyNotSupportedError";
  }
}

/** يُرفع حين يُطلب من المحوّل ما لم يُوصَّل بعد. */
export class ProviderNotReadyError extends Error {
  constructor(what: string) {
    super(`مزوّد الدفع غير جاهز: ${what}`);
    this.name = "ProviderNotReadyError";
  }
}
