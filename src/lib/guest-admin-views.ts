/**
 * قراءات الإدارة لدعم الضيف (طابور البريد، تاريخ الإقرار، غير المربوط، البحث
 * بالإيصال): أنواعٌ ومساعداتٌ نقيّة بلا عميل، ليختبرها vitest وتبقى الواجهة رقيقة.
 * لا حقل لطفلٍ هنا أصلاً: الدالّات في القاعدة لا تُعيده.
 */

export type GuestAdminRow = {
  id: string;
  receipt_no: string | null;
  kind: string;
  status: string;
  review_reason: string | null;
  amount: number;
  currency: string;
  paid_amount: number | null;
  paid_currency: string | null;
  refunded_amount: number;
  country: string;
  recurring: boolean;
  provider: string | null;
  paid_at: string | null;
  created_at: string;
  claimed: boolean;
  claimed_at: string | null;
  claim_deadline: string | null;
  reserved_until: string | null;
  subscription_status: string | null;
  sub_stop_state: string | null;
  sub_stop_attempts: number | null;
  reviewed_at: string | null;
  email_hint: string | null;
};

export type RefundEvent = {
  at: string;
  refunded_total: number;
  full: boolean;
  backfilled: boolean;
};

export type ReviewHistoryRow = {
  log_id: number;
  reviewed_at: string;
  note: string | null;
  status_at_review: string;
  reason_at_review: string | null;
  refunded_at_review: number;
  reviewer_hint: string | null;
  support: GuestAdminRow;
  refunds: RefundEvent[];
};

export type NotificationsQueue = {
  email_on_hold: boolean;
  counts: Partial<Record<"pending" | "sent" | "failed" | "skipped", number>>;
  held: number;
  oldest_pending: string | null;
  failures: {
    id: string;
    kind: string;
    guest_mail: string | null;
    entity: string | null;
    attempts: number;
    error: string | null;
    created_at: string;
    recipient_hint: string | null;
  }[];
};

export const HISTORY_PAGE_SIZE = 50;

/** رقم الإيصال كما يكتبه المشرف: بلا مسافات، بأحرفٍ كبيرة، ويُضاف «G-» إن غاب. */
export function normalizeReceiptQuery(raw: string): string | null {
  let q = raw.replace(/\s+/g, "").toUpperCase();
  if (!q) return null;
  if (!q.startsWith("G-")) q = `G-${q}`;
  return /^G-[0-9A-Z-]{2,40}$/.test(q) ? q : null;
}

export type DeadlineState = "none" | "ok" | "soon" | "passed";

/** حالة موعدٍ (مهلة الربط أو مدّة الحفظ): «قريب» في الأيام الثلاثة الأخيرة. */
export function deadlineState(at: string | null, now: Date = new Date()): DeadlineState {
  if (!at) return "none";
  const ms = new Date(at).getTime() - now.getTime();
  if (Number.isNaN(ms)) return "none";
  if (ms <= 0) return "passed";
  return ms <= 3 * 86_400_000 ? "soon" : "ok";
}

/** حالة إيقاف الاشتراك كما يقرؤها المشرف. */
export function stopState(r: Pick<GuestAdminRow, "sub_stop_state" | "sub_stop_attempts">) {
  if (r.sub_stop_state === "done") return "done" as const;
  if (r.sub_stop_state === "pending")
    return (r.sub_stop_attempts ?? 0) >= 3 ? ("failing" as const) : ("pending" as const);
  return "none" as const;
}

/** مبالغ كلّ حدث ردّ من المجموع التراكميّ. */
export function refundSteps(events: RefundEvent[]): (RefundEvent & { step: number })[] {
  let prev = 0;
  return events.map((e) => {
    const step = Math.max(0, Math.round((e.refunded_total - prev) * 100) / 100);
    prev = Math.max(prev, e.refunded_total);
    return { ...e, step };
  });
}
