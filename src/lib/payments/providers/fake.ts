import { createHmac, timingSafeEqual } from "node:crypto";

import type {
  CheckoutRequest,
  CheckoutSession,
  PaymentEnv,
  PaymentEvent,
  PaymentEventKind,
  PaymentProvider,
} from "../types";

/**
 * المزوّد التجريبي: يعمل في وضع الاختبار وحده، ولا يُوجَّه إليه مالٌ حقيقي أبداً.
 *
 * يُفعَّل بـ`PAYMENTS_FAKE=1` في بيئة غير الإنتاج، ويُوقَّع حدثه بـHMAC كمزوّدٍ حقيقي،
 * فيمرّ بمسار الـwebhook نفسه (التوقيع، ومنع التكرار، والمطابقة). في live يعيد
 * `isConfigured` false دائماً، وقيد `payment_routes_guard` في القاعدة يمنع ربطه بطريقٍ live.
 */

/**
 * سرّ توقيع أحداثه، صريحٌ دائماً: لا سرّ افتراضي، فبلا `PAYMENTS_FAKE_SECRET` لا يُعدّ
 * المزوّد مهيّأً ولا يقبل حدثاً، ولا يُزوَّر حدثٌ بسرٍّ معروف من الكود.
 */
export const FAKE_SECRET_ENV = "PAYMENTS_FAKE_SECRET";
export const FAKE_SIGNATURE_HEADER = "x-fake-signature";

const KINDS: readonly PaymentEventKind[] = [
  "payment.succeeded",
  "payment.failed",
  "payment.refunded",
  "payment.disputed",
  "subscription.charged",
  "subscription.cancelled",
  "subscription.paused",
  "subscription.resumed",
  "subscription.ending",
];

/** ما طُلب من المزوّد التجريبي في هذه العملية: تفحصه الاختبارات بدل شبكةٍ حقيقية. */
export type FakeAction = "portal" | "pause" | "resume" | "cancel";
export const fakeCalls: { action: FakeAction; subscriptionId: string }[] = [];
const failures = new Map<FakeAction, number>();
const lost = new Map<FakeAction, number>();
const paused = new Set<string>();
const customerEmails = new Map<string, string>();

/** البريد الذي كتبه الدافع في صفحة المزوّد التجريبي لهذا الاشتراك. */
export function setFakeCustomerEmail(subscriptionId: string, email: string): void {
  customerEmails.set(subscriptionId, email);
}

/** يُفشل الطلبات التالية من هذا النوع بعددها، ليُختبر مسار إعادة المحاولة. */
export function failNext(action: FakeAction, times = 1): void {
  failures.set(action, times);
}

/** الطلبات التالية من هذا النوع تُنفَّذ ويضيع جوابها، كانقطاعٍ بعد الأثر. */
export function loseNextAnswer(action: FakeAction, times = 1): void {
  lost.set(action, times);
}

/** يعيد المزوّد التجريبي إلى حاله الأولى بين الاختبارات. */
export function resetFake(): void {
  fakeCalls.length = 0;
  failures.clear();
  lost.clear();
  paused.clear();
  customerEmails.clear();
}

function act(action: FakeAction, subscriptionId: string): void {
  fakeCalls.push({ action, subscriptionId });
  const left = failures.get(action) ?? 0;
  if (left > 0) {
    failures.set(action, left - 1);
    throw new Error(`fake: ${action} أُفشل عمداً`);
  }
  if (action === "pause") paused.add(subscriptionId);
  if (action === "resume") paused.delete(subscriptionId);
  const gone = lost.get(action) ?? 0;
  if (gone > 0) {
    lost.set(action, gone - 1);
    throw new Error(`fake: ضاع جواب ${action}`);
  }
}

function secret(): string | null {
  const v = process.env[FAKE_SECRET_ENV];
  return v && v.length >= 16 ? v : null;
}

/** توقيع الحمولة الخام كما يفعل المزوّد التجريبي (للاختبارات ولصفحة المحاكاة لاحقاً). */
export function signFakePayload(rawBody: string, key: string | null = secret()): string {
  if (!key) throw new Error(`fake: ${FAKE_SECRET_ENV} غير مضبوط`);
  return createHmac("sha256", key).update(rawBody).digest("hex");
}

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export const fakeProvider: PaymentProvider = {
  id: "fake",

  capabilities() {
    return {
      hostedOnly: true,
      recurring: "native",
      testOnly: true,
      secretNames: [FAKE_SECRET_ENV],
      portal: true,
      pause: true,
    };
  },

  isConfigured(env: PaymentEnv = "test") {
    if (env === "live") return false;
    return (
      process.env["PAYMENTS_FAKE"] === "1" &&
      process.env["NODE_ENV"] !== "production" &&
      secret() !== null
    );
  },

  supportsRecurring() {
    return true;
  },

  supportsCurrency(currency: string) {
    return /^[A-Z]{3}$/.test(currency);
  },

  async createCheckout(req: CheckoutRequest): Promise<CheckoutSession> {
    if (!req.guestSupportId && !req.sponsorshipId) throw new Error("جلسة دفعٍ بلا مرجع");
    const id = `fake_${req.idempotencyKey}`;
    const sep = req.returnUrl.includes("?") ? "&" : "?";
    return {
      providerCheckoutId: id,
      checkoutUrl: `${req.returnUrl}${sep}fake_checkout=${encodeURIComponent(id)}`,
      ...(req.recurring ? { providerSubscriptionId: `fake_sub_${req.idempotencyKey}` } : {}),
    };
  },

  verifyWebhook(rawBody: string, headers: Headers) {
    const key = secret();
    if (!key) return false;
    const given = headers.get(FAKE_SIGNATURE_HEADER) ?? "";
    const want = signFakePayload(rawBody, key);
    const a = Buffer.from(given, "utf8");
    const b = Buffer.from(want, "utf8");
    return a.length === b.length && timingSafeEqual(a, b);
  },

  parseEvent(rawBody: string): PaymentEvent {
    const e = JSON.parse(rawBody) as Record<string, unknown>;
    const kind = KINDS.includes(e["kind"] as PaymentEventKind)
      ? (e["kind"] as PaymentEventKind)
      : "unknown";
    const id = str(e["id"]);
    if (!id) throw new Error("fake: حدثٌ بلا معرّف");
    return {
      providerEventId: id,
      kind,
      sponsorshipId: str(e["sponsorship_id"]),
      guestSupportId: str(e["guest_support_id"]),
      payerEmail: str(e["email"]),
      ...(e["payer_erased"] === true ? { payerErased: true } : {}),
      providerCustomerId: str(e["customer_id"]),
      providerCheckoutId: str(e["checkout_id"]),
      providerPaymentId: str(e["payment_id"]),
      providerPaymentAlias: str(e["payment_alias"]),
      providerSubscriptionId: str(e["subscription_id"]),
      amount: num(e["amount"]),
      currency: str(e["currency"]),
      payerAmount: num(e["payer_amount"]),
      payerCurrency: str(e["payer_currency"]),
      periodStart: str(e["period_start"]),
      refundedAmount: num(e["refunded_amount"]),
      refundedCurrency: str(e["refunded_currency"]),
      providerRefundId: str(e["refund_id"]),
      failureReason: str(e["failure_reason"]),
      occurredAt: str(e["occurred_at"]),
      providerSubscriptionStatus: str(e["subscription_status"]),
      effectiveAt: str(e["effective_at"]),
      nextChargeAt: str(e["next_charge_at"]),
    };
  },

  async cancelSubscription(providerSubscriptionId: string) {
    act("cancel", providerSubscriptionId);
  },

  async billingPortalLink({ subscriptionId }) {
    act("portal", subscriptionId);
    return { url: `https://fake.invalid/portal/${encodeURIComponent(subscriptionId)}` };
  },

  async subscriptionSnapshot(providerSubscriptionId: string) {
    return {
      status: paused.has(providerSubscriptionId) ? "paused" : "active",
      customerId: `fake_cus_${providerSubscriptionId}`,
      customerEmail: customerEmails.get(providerSubscriptionId) ?? null,
      nextChargeAt: null,
    };
  },

  async pauseSubscription(providerSubscriptionId: string) {
    act("pause", providerSubscriptionId);
  },

  async resumeSubscription(providerSubscriptionId: string) {
    act("resume", providerSubscriptionId);
  },
};
