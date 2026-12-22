/**
 * تحويل كفالات الأطفال إلى الجهات الميدانية (20261230202000 وما بعدها) — الأنواع والحساب بلا خادمٍ ولا React.
 *
 * القاعدة وحدها تقرّر من يعمل ماذا وبكم. هنا ما تعرضه الشاشة منها: أين وصل التحويل، ومن ينتظره،
 * وكيف يجتمع المجموع. المبالغ تصل أرقاماً بخانتين وتُجمع بالسنت، فلا يظهر فرقٌ من كسر عشري.
 */

/** كلّ رمزٍ تعيده دوالّ التحويل. لكلٍّ نصٌّ واحد بالعربية والإنجليزية في `admin/transfers/codes.ts`. */
export const TRANSFER_CODES = [
  // الجلسة والصلاحية
  "mfa_required",
  "not_authorised",
  "not_found",
  "not_named",
  "same_person",
  "same_admin",
  "person_is_org",
  "other_approver",
  "officer_only",
  "not_officer",
  // الإعداد
  "reason_required",
  "note_required",
  "bad_country",
  "bad_org",
  "bad_policy",
  "bad_account",
  "bad_start_month",
  "bad_days",
  "bad_people",
  "role_mismatch",
  "person_without_mfa",
  "no_safeguarding_officer",
  "fund_allocations_exist",
  // كشف المزوّد
  "bad_file",
  "bad_rows",
  "bad_columns",
  "too_large",
  "bank_evidence",
  "in_batch",
  // التحويل
  "transfer_not_configured",
  "settings_changed",
  "bad_currency",
  "bad_month",
  "batch_open",
  "nothing_ready",
  "too_many",
  "bad_state",
  "stale_view",
  "line_changed",
  "bad_bank_ref",
  "bank_ref_used",
  "bad_date",
  "bad_amount",
  "amount_mismatch",
  // الحجز
  "bad_reason",
  "already_held",
  // الجهة
  "locked",
  "received_first",
  "bad_problem",
  "over_received",
  "slip_type",
  "slip_size",
  "slip_missing",
  "slip_reused",
  "upload_failed",
  // التأكيد والعائد
  "slip_deleted",
  "slip_changed",
  "handover_missing",
  "short_handover",
  "return_pending",
  "handover_marked",
  "problem_missing",
  "rows_open",
  "nothing_left",
  // ما لا اسم له
  "failed",
] as const;
export type TransferCode = (typeof TRANSFER_CODES)[number];

/** لِمَ ليست الدفعة في التحويل. */
export const HOLD_CODES = [
  "refunded",
  "disputed",
  "review",
  "amount",
  "family",
  "safeguarding",
  "refund_due",
  "child_frozen",
  "child_left",
  "in_fund",
  "not_settled",
  "nothing_left",
  "no_setting",
] as const;
export type HoldCode = (typeof HOLD_CODES)[number];

/** ما قاله الخادم عن كلّ صفٍّ في كشف المزوّد. */
export const SETTLEMENT_ROW_CODES = [
  "created",
  "duplicate",
  "already_settled",
  "bad_ref",
  "source_unknown",
  "source_ambiguous",
  "source_not_paid",
  "manual_payment",
  "currency_mismatch",
  "bad_amount",
  "gross_mismatch",
  "bad_sum",
  "bad_date",
  "bad_payout_ref",
  "bad_row",
] as const;
export type SettlementRowCode = (typeof SETTLEMENT_ROW_CODES)[number];

export const HOLD_REASONS = ["review", "amount", "family", "safeguarding"] as const;
export type HoldReason = (typeof HOLD_REASONS)[number];
export const HANDOVER_PROBLEMS = ["family_unreachable", "child_left", "other"] as const;
export type HandoverProblem = (typeof HANDOVER_PROBLEMS)[number];

export type FeePolicy = "wamy_bears" | "deducted";
export type BatchStatus = "draft" | "submitted" | "authorised" | "recorded" | "cancelled";
export type RowStatus = "transferred" | "delivered" | "waiting_family" | "returned";

export type TransferOrg = {
  org_id: string;
  org: string;
  fee_policy: FeePolicy;
  start_month: string;
  can_prepare: boolean;
  can_import: boolean;
};
export type BatchSummary = {
  id: string;
  batch_no: string;
  org_id: string;
  org: string;
  currency: string;
  month: string;
  status: BatchStatus;
  total: number | null;
  lines: number;
  waiting: number;
  delivered: number;
  transferred_on: string | null;
  days: number | null;
  received: boolean;
  closed: boolean;
};
export type Coverage = {
  org_id: string;
  currency: string;
  sent: number;
  open: number;
  ready: number;
  out: number;
  out_by_code?: Partial<Record<HoldCode, number>>;
};
export type TransferBoard = {
  country: string;
  admin: boolean;
  orgs: TransferOrg[];
  batches: BatchSummary[];
  coverage: Coverage[];
  no_setting: number | null;
};
export type TurnKind = "submit" | "authorise" | "record" | "confirm";
export type Turn = {
  id: string;
  batch_no: string;
  country: string;
  org: string;
  currency: string;
  month: string;
  total: number | null;
  turn: TurnKind;
  count: number;
};

export type LineRow = {
  id: string;
  status: RowStatus;
  handed_on: string | null;
  handed_amount: number | null;
  handed_currency: string | null;
  due: number | null;
  short: boolean | null;
  problem: HandoverProblem | null;
  waiting_reason: string | null;
  slip: boolean;
  returned_on: string | null;
  return_pending: boolean;
};
export type BatchLine = {
  id: string;
  line_no: number;
  child: string;
  month: string;
  paid: number;
  refunded: number;
  fee: number;
  sent: number;
  resent: boolean;
  row: LineRow | null;
};
export type ExcludedLine = {
  child: string;
  month: string;
  paid?: number;
  refunded?: number;
  code?: HoldCode;
  note?: string | null;
};
export type TransferReturn = {
  id: string;
  line_no: number | null;
  amount: number;
  currency: string;
  returned_on: string;
  bank_ref: string;
  reason: string;
  state: "proposed" | "confirmed" | "refused";
  mine: boolean;
};
export type StepKey = "prepared" | "submitted" | "authorised" | "recorded" | "received";
export type BatchCan = Record<
  | "prepare"
  | "submit"
  | "cancel"
  | "return"
  | "authorise"
  | "record"
  | "not_sent"
  | "propose_return"
  | "confirm",
  boolean
>;
export type BatchScreen = {
  batch: {
    id: string;
    batch_no: string;
    country: string;
    org_id: string;
    org: string;
    currency: string;
    month: string;
    status: BatchStatus;
    total: number | null;
    fee_total: number | null;
    fee_policy: FeePolicy;
    hash: string | null;
    transferred_on: string | null;
    received_on: string | null;
    received_amount: number | null;
    received_currency: string | null;
    closed_at: string | null;
    bank_account_ref?: string;
    bank_ref?: string | null;
    cancel_reason?: string | null;
  };
  lines: BatchLine[];
  excluded: ExcludedLine[];
  account: {
    undistributed: number | null;
    waiting: number | null;
    open_rows: number | null;
  } | null;
  returns: TransferReturn[];
  ready_left_out: number;
  changed: number;
  corrections: { line_no: number; amount: number }[];
  can: BatchCan;
  steps: { step: StepKey; at: string; mine: boolean; who?: string | null }[];
  why: Record<TurnKind, TransferCode | null>;
  named: { prepare: string[]; approve: string[]; confirm: string[] } | null;
  refs: Record<
    string,
    { code: string; orphan?: string; payment?: string | null; guest?: string | null }
  >;
};

export type OrgRow = {
  id: string;
  line_no: number;
  child: string;
  month: string;
  amount: number;
  due: number | null;
  status: RowStatus;
  handed_on: string | null;
  handed_amount: number | null;
  handed_currency: string | null;
  slip: boolean;
  problem: HandoverProblem | null;
  return_pending: boolean;
};
export type OrgBatch = {
  id: string;
  batch_no: string;
  month: string;
  transferred_on: string;
  total: number;
  currency: string;
  received_on: string | null;
  received_amount: number | null;
  received_currency: string | null;
  undistributed: number | null;
  closed: boolean;
  rows: OrgRow[];
  not_in: string[];
};

/* ── الحساب ─────────────────────────────────────────────────────────── */

const cents = (n: number | string | null | undefined) => Math.round(Number(n ?? 0) * 100);
/** مجموعٌ بالسنت، فثلاثة عشر سطراً بعُشرٍ لا تزيد هللةً. */
export const addMoney = (values: (number | string | null | undefined)[]) =>
  values.reduce<number>((a, v) => a + cents(v), 0) / 100;

export type BatchSums = {
  /** كلّ ما دُفع: ما في القائمة وما بقي خارجها حين نعرف مبلغه. */
  paid: number;
  /** ما بقي خارج هذا التحويل، وعدده. الفريق يعرف العدد لا المبلغ. */
  held: number;
  heldCount: number;
  heldKnown: boolean;
  refunded: number;
  /** ما خُصم من المبلغ. تتحمّلها الندوة = صفر، والرسم في `feeBorne`. */
  fee: number;
  feeBorne: number;
  total: number;
  /** المدفوع ناقص المحجوز والمردود والمخصوم يساوي المجموع. */
  adds: boolean;
};

/** أرقام القائمة كما تُجمع على الشاشة: المدفوع − المحجوز − المردود − الرسوم = المجموع. */
export function batchSums(s: Pick<BatchScreen, "lines" | "excluded" | "batch">): BatchSums {
  const heldKnown = s.excluded.every((e) => typeof e.paid === "number");
  const held = heldKnown ? addMoney(s.excluded.map((e) => e.paid)) : 0;
  const inList = addMoney(s.lines.map((l) => l.paid));
  const refunded = addMoney(s.lines.map((l) => l.refunded));
  const fees = addMoney(s.lines.map((l) => l.fee));
  const deducted = s.batch.fee_policy === "deducted";
  const paid = addMoney([inList, held]);
  const fee = deducted ? fees : 0;
  const total = Number(s.batch.total ?? 0);
  return {
    paid,
    held,
    heldCount: s.excluded.length,
    heldKnown,
    refunded,
    fee,
    feeBorne: deducted ? 0 : fees,
    total,
    adds: cents(paid) - cents(held) - cents(refunded) - cents(fee) === cents(total),
  };
}

/* ── الخطوات ────────────────────────────────────────────────────────── */

export const STEP_ORDER = [
  "prepared",
  "submitted",
  "authorised",
  "recorded",
  "received",
  "handed",
  "confirmed",
] as const;
export type StepName = (typeof STEP_ORDER)[number];
export type StepView = {
  step: StepName;
  state: "done" | "now" | "todo";
  at?: string;
  mine?: boolean;
  who?: string | null;
  /** «7 من 20» في التسليم والتأكيد. */
  done?: number;
  of?: number;
};

/** صفٌّ لا ينتظر الجهة: سُلّم كاملاً، أو قالت لِمَ لم يُسلَّم، أو عاد ماله. */
const handled = (r: LineRow) =>
  !(r.status !== "delivered" && r.short) &&
  (r.status !== "transferred" || r.handed_on !== null || r.problem !== null);

/** سطر الخطوات السبع: ما تمّ ومن عمله ومتى، وواحدةٌ فقط هي «الآن». */
export function batchSteps(s: BatchScreen): StepView[] {
  const by = new Map(s.steps.map((x) => [x.step as StepName, x]));
  const rows = s.lines.flatMap((l) => (l.row ? [l.row] : []));
  const of = rows.length;
  const count = {
    handed: rows.filter(handled).length,
    confirmed: rows.filter((r) => r.status !== "transferred").length,
  };
  let open = s.batch.status === "cancelled" || s.batch.closed_at !== null;
  return STEP_ORDER.map((step): StepView => {
    const counted = step === "handed" || step === "confirmed";
    const hit = by.get(step);
    const done = counted ? of > 0 && count[step] === of : hit !== undefined;
    const state = done ? "done" : open ? "todo" : "now";
    if (state === "now") open = true;
    return {
      step,
      state,
      ...(hit && {
        at: hit.at,
        mine: hit.mine,
        ...(hit.who === undefined ? {} : { who: hit.who }),
      }),
      ...(counted && of > 0 && { done: count[step], of }),
    };
  });
}

export type NextAction =
  | "refresh" // تغيّرت القائمة: تُحدَّث قبل الإرسال
  | "submit"
  | "send_back" // تغيّرت بعد الإرسال: تُعاد إلى من جهّزها
  | "authorise"
  | "record"
  | "confirm"
  | "decide_return"
  | "remainder" // بقي مالٌ عند الجهة بعد أن استقرّ كلّ صفّ
  | "wait_submit"
  | "wait_authorise"
  | "wait_record"
  | "wait_received"
  | "wait_handover"
  | "wait_confirm"
  | "wait_return"
  | "wait_remainder"
  | "settings_changed"
  | "closed"
  | "cancelled";
/** `why`: لِمَ لا يعمل القارئ هذه الخطوة بنفسه، حين تنتظر غيره. */
export type Next = { action: NextAction; count?: number; why?: TransferCode | null };

/** صفٌّ ينتظر المؤكِّد: سُلّم كاملاً بإيصال، أو قالت الجهة لِمَ لم يُسلَّم. الناقص تكمله الجهة أولاً. */
export const awaitsConfirm = (r: LineRow) =>
  !r.return_pending &&
  ((r.status === "transferred" && r.problem !== null) ||
    ((r.status === "transferred" || r.status === "waiting_family") &&
      r.handed_on !== null &&
      !r.short));

/** خطوةٌ واحدة في كلّ لحظة: ما يعمله القارئ الآن، أو من ينتظره التحويل. */
export function nextAction(s: BatchScreen): Next {
  const { status } = s.batch;
  if (status === "cancelled") return { action: "cancelled" };
  if (status === "draft") {
    if (s.why.submit === "settings_changed") return { action: "settings_changed" };
    if (!s.can.submit) return { action: "wait_submit", why: s.why.submit };
    if (s.changed > 0 || s.ready_left_out > 0)
      return { action: "refresh", count: Math.max(s.changed, s.ready_left_out) };
    return { action: "submit" };
  }
  if (status === "submitted") {
    if (s.why.authorise === "settings_changed") return { action: "settings_changed" };
    if (s.changed > 0 && s.can.return) return { action: "send_back", count: s.changed };
    if (s.can.authorise && !s.why.authorise) return { action: "authorise" };
    return { action: "wait_authorise", why: s.why.authorise };
  }
  if (status === "authorised")
    return s.can.record ? { action: "record" } : { action: "wait_record", why: s.why.record };
  if (s.batch.closed_at) return { action: "closed" };

  const rows = s.lines.flatMap((l) => (l.row ? [l.row] : []));
  const pending = s.returns.filter((r) => r.state === "proposed");
  const canConfirm = s.can.confirm && !s.why.confirm;
  const decide = pending.filter((r) => !r.mine).length;
  if (canConfirm && decide > 0) return { action: "decide_return", count: decide };
  const ready = rows.filter(awaitsConfirm).length;
  if (ready > 0)
    return canConfirm
      ? { action: "confirm", count: ready }
      : { action: "wait_confirm", count: ready, why: s.why.confirm };
  if (pending.length > 0) return { action: "wait_return", count: pending.length };
  if (!s.batch.received_on) return { action: "wait_received" };
  const left = rows.filter((r) => !handled(r)).length;
  if (left > 0) return { action: "wait_handover", count: left };
  return s.can.propose_return ? { action: "remainder" } : { action: "wait_remainder" };
}

/* ── ما يلزم قبل أوّل تحويل ─────────────────────────────────────────── */

export type SetupState = {
  /** مسؤول حماية فعّال؛ `null` حين لا يعرف القارئ (فريق الدولة). */
  officer: boolean | null;
  settings: { country: string; status: "proposed" | "active" | "refused" | "retired" }[] | null;
};
export type SetupStep = "officer" | "settings" | "settings_wait" | "statement" | "prepare";

/** أوّل ما ينقص، بترتيبه. `null` حين لا ينقص شيء. */
export function setupNeeds(board: TransferBoard, setup: SetupState): SetupStep | null {
  if (setup.officer === false) return "officer";
  if (board.orgs.length === 0) {
    const proposed = setup.settings?.some(
      (x) => x.country === board.country && x.status === "proposed",
    );
    return proposed ? "settings_wait" : "settings";
  }
  if (board.batches.some((b) => b.status !== "cancelled")) return null;
  if (board.coverage.some((c) => c.ready > 0)) return "prepare";
  return "statement";
}

/* ── اليوم والشهر والمبلغ المكتوب ───────────────────────────────────── */

/** يوم الرياض كما تحسبه القاعدة (`transfer_today`)، لا يوم الجهاز. */
export function riyadhToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** هذا الشهر وما قبله، الأحدث أوّلاً: «2026-12». */
export function recentMonths(today: string, n: number): string[] {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

export const MONEY_INPUT = /^\d{1,9}(\.\d{1,2})?$/;
/** ما كُتب باليد مبلغاً: يُقبل الفاصل للآلاف ويُسقط، والباقي بخانتين على الأكثر. `null` لما سواه. */
export function readMoney(text: string): string | null {
  const t = text
    .trim()
    .replace(/[\s\u066C]/g, "")
    .replace(/,(?=\d{3}(\D|$))/g, "");
  return MONEY_INPUT.test(t) && Number(t) > 0 ? t : null;
}

/** «950.00 USD» كما يكتبها البنك: الرمز بثلاثة أحرف لا بعلامةٍ تشترك فيها عملات. */
export function bankMoney(amount: number | string, currency: string): string {
  const text = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount));
  return `${text} ${currency}`;
}

/* ── صورة الإيصال ───────────────────────────────────────────────────── */

export const SLIP_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const SLIP_MAX_BYTES = 10 * 1024 * 1024;

/** نوع الملفّ وحجمه قبل أن يُطلب له مسار. الخادم يفحصهما ثانيةً، والمخزن ثالثة. */
export function checkSlip(
  type: string,
  size: number,
): { ok: true; ext: string } | { ok: false; code: "slip_type" | "slip_size" } {
  const ext = Object.hasOwn(SLIP_TYPES, type) ? SLIP_TYPES[type] : undefined;
  if (!ext) return { ok: false, code: "slip_type" };
  if (!(size > 0) || size > SLIP_MAX_BYTES) return { ok: false, code: "slip_size" };
  return { ok: true, ext };
}

/* ── الجهة: صفّاً صفّاً ─────────────────────────────────────────────── */

export type OrgRowState =
  "todo" | "short" | "sent" | "problem" | "confirmed" | "waiting" | "returned" | "return_pending";

/** حالة صفّ الطفل كما تراه الجهة: ما ينقصه أوّلاً. */
export function orgRowState(r: OrgRow): OrgRowState {
  if (r.status === "delivered") return "confirmed";
  if (r.status === "returned") return "returned";
  if (r.return_pending) return "return_pending";
  if (r.handed_on !== null)
    return r.due !== null && cents(r.handed_amount) < cents(r.due) ? "short" : "sent";
  if (r.status === "waiting_family") return "waiting";
  if (r.problem !== null) return "problem";
  return "todo";
}

/** بعد حفظ صفّ: التالي الذي ينقصه شيء، بعده ثم من أوّل القائمة. الصفّ نفسه لا يعود فوراً. */
export function nextOrgRow(rows: OrgRow[], after: string): string | null {
  const at = rows.findIndex((r) => r.id === after);
  const order = [...rows.slice(at + 1), ...rows.slice(0, Math.max(at, 0))];
  return order.find((r) => ["todo", "short"].includes(orgRowState(r)))?.id ?? null;
}

export type OrgProgress = {
  done: number;
  of: number;
  /** ما ينقص صاحبَه فعلٌ من الجهة: لم يُسجَّل، أو سُلّم أقلّ من المستحقّ. */
  left: number;
  nextId: string | null;
};
export function orgProgress(b: Pick<OrgBatch, "rows">): OrgProgress {
  const need = b.rows.filter((r) => ["todo", "short"].includes(orgRowState(r)));
  return {
    done: b.rows.length - need.length,
    of: b.rows.length,
    left: need.length,
    nextId: need[0]?.id ?? null,
  };
}

/** ما بقي عند الجهة ولا صاحب له: نصيب أسرةٍ لم تُسلَّم بعد محفوظٌ لها، فلا يُطلب إعادته. */
export function orgLeftover(b: Pick<OrgBatch, "rows" | "undistributed">): number {
  const kept = b.rows
    .filter((r) => r.handed_on === null && ["transferred", "waiting_family"].includes(r.status))
    .reduce((a, r) => a + cents(r.due), 0);
  return Math.max(cents(b.undistributed) - kept, 0) / 100;
}
