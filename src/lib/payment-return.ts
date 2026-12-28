import type { GiftRelation } from "@/lib/gift-dedication";
import type { MyRequest } from "@/lib/sponsorships.functions";

/**
 * حال العودة من بوابة الدفع كما تُعرض للكافل: أربع حالات، وخامسةٌ لمالٍ وصل ولم تبدأ به كفالة
 * (`arrived`): سبقه غيره إلى الطفل، أو ألغى طلبه، أو وصل بغير عملته، أو نراجع تحويله، أو وصل بعد أن
 * انتهت كفالته (`after`).
 *
 * تُحسب من صفّ الدفعة كما قرأه الخادم، لا من معاملات الرابط: رابط العودة يمكن أن يُكتب
 * باليد، فلا يقول «نجح» إلا القيد المسجّل.
 */
export type PaymentReturnState = "success" | "pending" | "failed" | "expired" | "arrived";

export type PaymentReturn = {
  state: PaymentReturnState;
  /** اسم البطاقة المعروض للطفل وحده: لا صورة ولا موضع. */
  childName: string | null;
  amount: number | null;
  currency: string | null;
  /** مرجع الدفعة كما يراه الكافل في كشفه (DEMO- في التجربة). */
  reference: string | null;
  /** المقابل بعملة بلد الكافل كما عُرض قبل الدفع (تقريبي)، بسعره وتاريخه. */
  displayLine?: { ar: string; en: string } | null;
  /** once or every month, when known: the wording follows it (a one-off gift starts nothing) */
  cadence?: "monthly" | "one_time" | null;
  /** عمّن أُعطيت هذه الكفالة، كما اختار صاحبها: صلةٌ بلا اسم. */
  dedication?: GiftRelation | null;
  /** ما لم تبدأ به كفالة بعد: حالُ الطلب بجملة `RequestLine`، وهي نفسها في كلّ شاشة. */
  request?: MyRequest;
  /** وصل ماله ولم يُقيَّد: نراجعه، أو نردّه إليه، أو رُدّ، من بند المال نفسه (`refused_money`). */
  after?: MoneyBack;
};

export type MoneyBack = {
  state: "checking" | "returning" | "returned";
  amount: number;
  currency: string;
};

/** صفحةٌ أغلقناها نحن: لا بطاقة رُفضت، ولا دفعة تُكمل من مكانها. */
const CLOSED = [
  "sponsorship_cancelled",
  "child_exit",
  "child_taken",
  "replaced",
  "request_ended",
  "paid_another_way",
  "amount_changed",
  "checkout_expired",
];

/** جلسة دفعٍ لم تكتمل خلال يومٍ تُعدّ منتهية: البوابة لا تقبلها بعده. */
export const PENDING_TTL_MS = 24 * 60 * 60 * 1000;

export function paymentReturnState(
  row: { status: string; created_at: string; failure_reason?: string | null } | null,
  now: number = Date.now(),
  request?: Pick<MyRequest, "state">,
): PaymentReturnState {
  // مالُه عندنا أو عاد إليه: لا يُقال «بدأت» ولا «لم تكتمل» مهما كان صفّ دفعته.
  if (request && ["recorded", "checking", "returning", "returned"].includes(request.state))
    return "arrived";
  if (!row) return "expired";
  if (row.status === "paid") return "success";
  if (row.status === "pending") {
    const at = Date.parse(row.created_at);
    return Number.isFinite(at) && now - at > PENDING_TTL_MS ? "expired" : "pending";
  }
  if (row.status === "expired" || row.status === "cancelled") return "expired";
  return CLOSED.includes(row.failure_reason ?? "") ? "expired" : "failed";
}

/** ما يُقال من `refused_money`: ما نراجعه (وصل بغير عملتها) أوّلاً، فلا يدفع ثانيةً، ثم ما لم يُردّ بعد. */
export const refusedMoney = (all: readonly MoneyBack[]): MoneyBack | undefined =>
  all.find((m) => m.state === "checking") ??
  all.find((m) => m.state === "returning") ??
  all.find((m) => m.state === "returned");

/** فترات الانتظار بين قراءات الحالة المعلّقة: تتضاعف حتى حدٍّ، وتتوقّف بعد عددٍ محدود. */
export const POLL_DELAYS_MS: readonly number[] = [2000, 4000, 8000, 15000, 30000, 30000];
