/**
 * تحليلات مركز التواصل وحقوق صاحب البيانات (`20261226103000`).
 *
 * القاعدة تحسب كل شيء: `cc_analytics` تقرأ `cc_daily_metrics` والأفواج والقيمة الدائمة وجودة
 * البيانات، وتخفي كل عدد من ١ إلى ٤ عن فرق الدول (`cc_cell`)، والمبلغ يتبع عدده. هنا الأنواع
 * وما يلزم الواجهة فقط، ومرآة لجدول الاحتفاظ المجمّد `cc_retention_policy`.
 */

/** عدد قد تخفيه القاعدة: null يعني خلية صغيرة مخفية. */
export type Cell = number | null;

/** خانة فوج: "pending" إن لم يحن وقتها بعد، وnull إن خُفيت. */
export type CohortCell = Cell | "pending";

export const METRICS = [
  "contacts_new",
  "guests_paid",
  "guests_claimed",
  "sponsorships_started",
  "sponsorships_ended",
  "messages_in",
  "messages_out",
  "tickets_opened",
  "tickets_resolved",
  "first_responses",
] as const;
export type Metric = (typeof METRICS)[number];

export const QUALITY_CHECKS = [
  "contacts_without_country",
  "members_without_confirmed_email",
  "paid_guests_unlinked",
  "email_collisions_30d",
  "open_tickets_over_30d",
  "bodies_past_retention",
] as const;
export type QualityCheck = (typeof QUALITY_CHECKS)[number];

export type Analytics = {
  country: string | null;
  days: number;
  since: string;
  rolled_at: string | null;
  small_hidden: boolean;
  totals: Partial<Record<Metric | "first_response_avg_minutes", Cell>>;
  gifts: { currency: string; count: Cell; amount: Cell }[];
  cohorts: { month: string; size: Cell; m1: CohortCell; m3: CohortCell; m6: CohortCell }[];
  ltv: { currency: string; donors: Cell; total: Cell; per_donor: Cell }[];
  quality: Partial<Record<QualityCheck, Cell>>;
};

/** التجميع يجري كلّ ساعة: أقدمُ من ست ساعات يعني أنه يتعثّر، فالأعداد ناقصةٌ بعد ذلك الوقت. */
export function rollupStalled(rolledAt: string | null, now = Date.now()): boolean {
  return rolledAt !== null && now - Date.parse(rolledAt) > 6 * 3600_000;
}

/** حدّ الإخفاء نفسه في `cc_cell`: من ١ إلى ٤ لغير المدير. */
export const SMALL_CELL_MAX = 4;
export function hideSmall(n: number, admin: boolean): Cell {
  return !admin && n >= 1 && n <= SMALL_CELL_MAX ? null : n;
}

export const PERIODS = [7, 30, 90, 365] as const;
export function clampDays(d: number): number {
  return Math.min(Math.max(Number.isFinite(d) ? Math.trunc(d) : 30, 7), 365);
}

/** نسبة الاحتفاظ في الفوج، أو null إن خُفي أحد العددين أو كان الفوج فارغاً. */
export function retentionPct(size: Cell, kept: CohortCell): number | null {
  if (size == null || kept == null || kept === "pending" || size === 0) return null;
  return Math.round((kept / size) * 100);
}

/** مرآة `cc_retention_policy` (أيام). يقفلها الاختبار مقابل الهجرة. */
export const RETENTION_DAYS = {
  outbound_body: 90,
  inbound_body_after_close: 365,
  lead_address_idle: 365,
  intake_attempts: 30,
  reply_tokens_expired: 0,
} as const;

export const DSR_REASON_MIN = 10;
export const DSR_REASON_MAX = 500;
export function reasonOk(r: string): boolean {
  const n = r.trim().length;
  return n >= DSR_REASON_MIN && n <= DSR_REASON_MAX;
}

export const ANALYTICS_ERRORS = [
  "forbidden",
  "bad_country",
  "not_found",
  "reason_required",
  "confirm_required",
  "already_erased",
  "staff_account",
  "failed",
] as const;
export type AnalyticsError = (typeof ANALYTICS_ERRORS)[number];
export const analyticsError = (e: string): AnalyticsError =>
  (ANALYTICS_ERRORS as readonly string[]).includes(e) ? (e as AnalyticsError) : "failed";

export type DsrRow = {
  id: string;
  type: "export" | "erasure";
  reason: string;
  at: string;
  result: Record<string, number>;
  mine: boolean;
};

export type EraseResult = {
  ok: true;
  request: string;
  suppressed: number;
  message_bodies: number;
  notes: number;
  lead_address: number;
  guest_supports: number;
  pending_notifications: number;
};

/** اسم ملف التصدير: معرّف الطلب وحده، بلا بريد ولا اسم. */
export function exportFileName(exportId: string): string {
  return `kahatayn-dsr-${exportId.replace(/[^0-9a-f-]/gi, "").slice(0, 36)}.json`;
}
