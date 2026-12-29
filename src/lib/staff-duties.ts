import { toCsv } from "@/lib/csv";

/** ما تشترك فيه شاشتا الدورين المستقلّين ولوحة تكليفهما: الأشكال كما تعيدها القاعدة (20261230500000)، بلا رسم. */

export type Duty = "protection" | "accountant";

/** كلّ رفضٍ قد يصل من دوالّ الدورين. نصوصها في `components/staff/duty-codes.ts`. */
export const DUTY_CODES = [
  "mfa_required",
  "not_authorised",
  "not_found",
  "note_required",
  "reason_required",
  "bad_input",
  "bad_month",
  // مسؤول الحماية
  "ticket_closed",
  "child_unknown",
  "child_missing",
  "child_frozen",
  "already_frozen",
  "not_frozen",
  "too_many",
  "escalation_required",
  // استرداد المحاسب
  "own_payment",
  "person_is_org",
  "bad_reference",
  "reference_used",
  "bad_date",
  "bad_amount",
  "over_due",
  "already_recorded",
  // التكليف
  "bad_duty",
  "person_unknown",
  "is_admin",
  "has_other_role",
  "has_duty",
  "not_holder",
  "no_factor",
  "already_asked",
  "same_admin",
  "failed",
] as const;
export type DutyCode = (typeof DUTY_CODES)[number];

/* ── مسؤول الحماية ──────────────────────────────────────────────────── */

export type ReportStage = "new" | "following" | "escalated" | "closed";
export const ESCALATION_TARGETS = [
  "wamy_safeguarding_lead",
  "country_office_lead",
  "child_services",
  "police",
  "other",
] as const;
export type EscalationTarget = (typeof ESCALATION_TARGETS)[number];
export const CLOSE_REASONS = [
  "escalated_external",
  "answered",
  "no_response",
  "out_of_scope",
] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

export type ReportRow = {
  id: string;
  ref: string;
  stage: ReportStage;
  at: string;
  due: string | null;
  late: boolean | null;
  file: string | null;
};
export type ProtectionBoard = {
  reports: ReportRow[];
  /** `id` هو البلاغ الذي يُرفع منه التجميد. */
  frozen: { id: string; file: string; at: string }[];
};
export type ReportChild = {
  file: string;
  name: string;
  country: string | null;
  age: number | null;
  frozen: boolean;
};
export type ReportDetail = {
  id: string;
  ref: string;
  stage: ReportStage;
  messages: { at: string; direction: "in" | "out" | "note"; body: string | null }[];
  escalations: {
    to: EscalationTarget;
    reference: string | null;
    note: string;
    at: string;
    mine: boolean;
  }[];
  child: ReportChild | null;
};
export type ReportStep =
  | { step: "link"; id: string; code: string }
  | { step: "follow"; id: string }
  | { step: "escalate"; id: string; to: EscalationTarget; reference: string; note: string }
  | { step: "close"; id: string; reason: CloseReason }
  | { step: "freeze" | "unfreeze"; id: string; note: string };
export type ProtectionLogRow = {
  id: number;
  step: string;
  at: string;
  ref: string;
  file: string | null;
};

/* ── المحاسب ────────────────────────────────────────────────────────── */

export type AccountPayment = {
  id: string;
  ref: string | null;
  provider_ref: string | null;
  file: string;
  paid_on: string;
  currency: string;
  paid: number;
  refunded: number;
  state: string;
  fee: number | null;
  net: number | null;
  settled_on: string | null;
  by_bank: boolean;
};
export type AccountBatch = {
  id: string;
  batch_no: string;
  org_id: string;
  org: string;
  country: string;
  currency: string;
  month: string;
  total: number | null;
  status: "draft" | "submitted" | "authorised" | "recorded";
  hash: string | null;
  lines: number;
  mine: boolean;
  transferred_on: string | null;
};
export type AccountOrg = {
  org_id: string;
  org: string;
  country: string;
  currency: string;
  can_prepare: boolean;
  ready: number;
  ready_sum: number;
  unmatched: number;
  held: number;
};
export type AccountRefund = {
  id: string;
  ref: string | null;
  file: string;
  currency: string;
  due: number;
  paid_on: string;
  own: boolean;
  recorded: { amount: number; on: string; reference: string; mine: boolean } | null;
};
export type AccountOverview = {
  month: string;
  payments: AccountPayment[];
  payments_count: number;
  unmatched: number;
  totals: { currency: string; paid: number; refunded: number; fee: number; net: number }[];
  orgs: AccountOrg[];
  batches: AccountBatch[];
  refunds: AccountRefund[];
};
export type AccountLines = {
  batch: string | null;
  lines: { line_no: number; file: string; month: string; sent: number }[];
  waiting: {
    file: string;
    month: string;
    amount: number;
    state: "ready" | "unmatched" | "held";
  }[];
};
/** صفٌّ في ملفّ الشهر. */
export type PaymentRow = {
  ref: string | null;
  provider_ref: string | null;
  file: string;
  country: string | null;
  month: string;
  paid_on: string;
  currency: string;
  paid: number;
  refunded: number;
  fee: number | null;
  net: number | null;
  settled_on: string | null;
  payout_ref: string | null;
  batch_no: string | null;
  sent: number | null;
  bank_ref: string | null;
  transferred_on: string | null;
};

/** الأعمدة هي المسمّاة وحدها: ما يزيده الخادم لا يصل ملفّاً يخرج من المنصّة. */
export function accountantCsv(
  rows: readonly PaymentRow[],
  head: Record<keyof PaymentRow, string>,
): string {
  const keys = Object.keys(head) as (keyof PaymentRow)[];
  return toCsv(rows.map((r) => Object.fromEntries(keys.map((k) => [head[k], r[k]]))));
}

const OPEN: readonly AccountBatch["status"][] = ["draft", "submitted", "authorised"];
/** الدفعة التي لم يخرج مالها بعد لهذه الجهة وهذه العملة: واحدةٌ على الأكثر. */
export const batchOf = (list: readonly AccountBatch[], org: string, currency: string) =>
  list.find((b) => b.org_id === org && b.currency === currency && OPEN.includes(b.status));

/** اثنا عشر شهراً من شهر اليوم إلى الوراء، «2026-02» فـ«2026-01». */
export function monthsBack(today: string, count = 12): string[] {
  const at = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  return Array.from({ length: count }, (_, i) => {
    const m = at - i;
    return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}`;
  });
}

/* ── التكليف ────────────────────────────────────────────────────────── */

export type DutyHolder = {
  who: string;
  email: string;
  duty: Duty;
  since: string;
  by: string | null;
  /** يغيب الباب عن حامله إن صار له دورٌ أوسع بعد التكليف. */
  active: boolean;
};
export type DutyRequest = {
  id: string;
  who: string;
  duty: Duty;
  wants: boolean;
  reason: string;
  at: string;
  by: string | null;
  mine: boolean;
};
