/**
 * تحويل كفالات الأطفال إلى الجهات الميدانية (20261230202000 وما بعدها) — الأنواع والحساب بلا خادمٍ ولا React.
 *
 * القاعدة وحدها تقرّر من يعمل ماذا وبكم. هنا ما تعرضه الشاشة منها: أين وصل التحويل، ومن ينتظره،
 * وكيف يجتمع المجموع. المبالغ تصل أرقاماً بخانتين وتُجمع بالسنت، فلا يظهر فرقٌ من كسر عشري.
 */
import { moneyScale } from "@/lib/format";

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
  "refund_recorded",
  "refund_told",
  "already_asked",
  "refund_only",
  "refund_disputed",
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
  "people_unknown",
  "role_mismatch",
  "person_without_mfa",
  "no_safeguarding_officer",
  "fund_allocations_exist",
  "unsent_before_start",
  // كشف المزوّد
  "bad_file",
  "bad_rows",
  "bad_columns",
  "too_large",
  "bank_evidence",
  "in_batch",
  "moved_in_batch",
  // التحويل
  "transfer_not_configured",
  "org_not_approved",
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
  "below_handed",
  "batch_closed",
  "slip_type",
  "slip_size",
  "slip_missing",
  "slip_reused",
  "slip_same",
  "upload_failed",
  // التأكيد والعائد
  "slip_deleted",
  "slip_changed",
  "slip_not_opened",
  "handover_missing",
  "short_handover",
  "received_unverified",
  "share_empty",
  "return_pending",
  "handover_marked",
  "problem_missing",
  "rows_open",
  "nothing_left",
  "gap_changed",
  // طلبُ كفالةٍ لم يُدفع
  "nothing_recorded",
  "money_recorded",
  "not_pending",
  "page_open",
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
  "part_in_fund",
  "org_not_approved",
  "before_start",
  "moved_unsettled",
  "return_short",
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
  "person_is_org",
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
/** أسرةٌ أخذت بعض نصيبها ثم غابت: تعذّر الباقي، أو قُبل أن يُنتظر عند الجهة. */
export type RestState = "stuck" | "waiting";
/**
 * ما ينتظره الصفّ الآن، ومن: تقوله القاعدة (`transfer_rows`) ولا تستنتجه شاشة. الجهة: `arrive` لم يُسجَّل ما وصل، و`hand`
 * يُسلَّم أو يُكمَّل، و`photo` رُدّت صورته. من يقبل: `accept`. المؤكِّد: `check` إيصالٌ يُفتح، و`absent` أسرةٌ لم يُوصل إليها.
 * المعتمِد: `left` غادر الطفل، و`gap` ينقص ممّا عاد، و`empty` لم يصل من نصيبه شيء. من يقرّر العائد: `decide`. ولا أحد:
 * `waits` يُحفظ لأسرته، و`done`.
 */
export type RowStep =
  | "arrive"
  | "hand"
  | "photo"
  | "accept"
  | "check"
  | "absent"
  | "left"
  | "gap"
  | "empty"
  | "decide"
  | "waits"
  | "done";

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
  /** أسرٌ لم يُوصل إليها: نصيبها عند الجهة ولو اكتمل التحويل. */
  waiting_family: number;
  delivered: number;
  transferred_on: string | null;
  days: number | null;
  received: boolean;
  closed: boolean;
  /** تسليماتٌ عاد مالها، ومجموع ما عاد وما لن يعود بعملته، ومبلغٌ وصل الجهة ناقصاً. */
  returned: number;
  arrived_short: boolean;
  back: { kind: "return" | "shortfall"; currency: string; sum: number }[];
};
export type Coverage = {
  org_id: string;
  currency: string;
  sent: number;
  open: number;
  ready: number;
  out: number;
  out_by_code?: Partial<Record<HoldCode, number>>;
  /** مجموع كلّ عددٍ منها بعملته. */
  sums?: Record<"sent" | "open" | "ready" | "out", number>;
  /** ما قبل شهر البداية، وباقي أشهرٍ بدأ صرفها من سجلّ الدعم: مكانهما السجلّ لا هذا التحويل. */
  before?: CountSum;
  part?: CountSum;
};
export type CountSum = { count: number; sum: number };
export type TransferBoard = {
  country: string;
  admin: boolean;
  orgs: TransferOrg[];
  batches: BatchSummary[];
  coverage: Coverage[];
  no_setting: number | null;
};
/** دفعاتٌ سبقت انتقال أطفالها ولم يُقل أسُوّيت أم تُرسل: يُسأل عنها المدير من رأس اللوحة. */
export const movedCount = (b: Pick<TransferBoard, "coverage">): number =>
  b.coverage.reduce((n, x) => n + (x.out_by_code?.moved_unsettled ?? 0), 0);
/** الخطوات الأربع التي تقول القاعدة لِمَ لا يعملها القارئ. */
export type WhyKey = "submit" | "authorise" | "record" | "confirm";
/** ومعها: قيل إنه لم يُرسل، ومبلغٌ وصل ينتظر من يقبله، ومالٌ ناقصٌ في الحساب. */
/** `moved`: أشهرٌ لأطفالٍ انتقلوا تنتظر قول مدير، قبل أيّ تحويل: `id` الجهة، ولا رقم تحويل. و`moved_nobody`: كلُّ مديرٍ يملك إحدى الجهتين. */
export type TurnKind = WhyKey | "recheck" | "accept" | "gap" | "moved" | "moved_nobody";
export type Turn = {
  id: string;
  batch_no: string | null;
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
  step: RowStep;
  /** مبلغُ الخطوة كما يقبله الخادم من زرّها، بعملته. */
  ask: number | null;
  ask_currency: string;
  short: boolean | null;
  /** سُلّم له بعضُ نصيبه، وباقيه عند الجهة الآن. */
  more?: number | null;
  rest?: RestState | null;
  problem: HandoverProblem | null;
  waiting_reason: string | null;
  slip: boolean;
  /** لِمَ أعاد المؤكِّد الإيصال إلى الجهة، حتى تسجّل غيره. */
  slip_refused?: string | null;
  returned_on: string | null;
  /** كم عاد من نصيبه حتى الآن. `null` لصفٍّ لم يعد، ولما أُقفلت قصّته. */
  came: number | null;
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
  /** جهةُ الطفل يوم دُفع هذا الشهر إن كانت غير جهته اليوم، أو `null`. */
  moved: string | null;
  /** قال مديرٌ إنه لم يُسوَّ عند تلك الجهة. وبغيره لم يقل أحدٌ شيئاً، ولا يُدّعى. */
  moved_said: boolean;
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
  /** `shortfall` نقصٌ لن يعود، فلا رقم له في البنك. */
  kind: "return" | "shortfall";
  line_no: number | null;
  amount: number;
  currency: string;
  returned_on: string;
  bank_ref: string | null;
  reason: string;
  state: "proposed" | "confirmed" | "refused";
  mine: boolean;
  /** يُؤكَّد الآن: لا ينتظر أن يُقبل ما وصل. */
  ready: boolean;
};
export type StepKey = "prepared" | "submitted" | "authorised" | "recorded" | "received";
export type BatchCan = Record<
  | "prepare"
  | "submit"
  | "cancel"
  | "return"
  | "authorise"
  | "record"
  | "record_reason"
  | "not_sent"
  | "propose_return"
  | "accept_received"
  | "confirm",
  boolean
>;
/**
 * ما يقوله المبلغ الواصل: `short` بعملة التحويل وأقلّ منه، و`unverified` بعملةٍ أخرى بعيدٌ عن سعر المنصّة أو لا سعر
 * لها، و`accepted` قبله مشرفٌ لم يشارك.
 */
export type ReceivedState = "ok" | "accepted" | "unverified" | "short";
/** لِمَ لا يُصدَّق السعر: لا سعر، أو كتبه من له يدٌ في التحويل، أو قفز عمّا قبله، أو بعيدٌ عنه ما وصل. */
export type RateDoubt = "no_rate" | "writer" | "jump" | "far";
/** من قال ومتى ولماذا، للمشرف وحده. */
export type LogRow = {
  id: number;
  at: string;
  action: string;
  who: string | null;
  line_no: number | null;
  reason: string | null;
  problem: HandoverProblem | null;
  amount: number | null;
  currency: string | null;
  on: string | null;
  bank_ref: string | null;
  for: string | null;
};
/** ما يكتبه السجلّ من خطوات، بترتيب حدوثها. ما ليس هنا يُعرض «خطوةٌ أخرى». */
export const LOG_ACTIONS = [
  "prepare",
  "submit",
  "return",
  "cancel",
  "authorise",
  "authorise_refused",
  "not_sent",
  "disputed_not_sent",
  "record",
  "record_refused",
  "received",
  "received_again",
  "received_late",
  "received_accept",
  "received_accept_back",
  "handover",
  "handover_problem",
  "handover_rest",
  "handover_withdrawn",
  "family_wait",
  "slip_open",
  "slip_refuse",
  "slip_reused",
  "slip_same",
  "confirm",
  "return_propose",
  "shortfall_propose",
  "return_confirm",
  "return_refuse",
  "batch_closed",
  "batch_reopened",
] as const;
export type LogAction = (typeof LOG_ACTIONS)[number];
/** لِمَ ينتظر ما وصل مديراً يقبله: نقص، أو سعرٌ لا يُصدَّق، أو أسرةٌ أخذت أكثر من نصيبها، أو أُنقص المكتوب، أو وصل جزءٌ بعد الإغلاق. */
export const WAITS = ["short", "rate", "over", "lowered", "late"] as const;
export type Waits = (typeof WAITS)[number];
/** تسليمٌ سبق هذا الذي في الصفّ: بيومه ومبلغه وإيصاله. */
export type HandedPart = { handed_on: string; amount: number; confirmed: boolean };
export type Said = { at: string; mine: boolean; who: string | null; reason: string | null };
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
    received_state: ReceivedState | null;
    /** كم وصل لكلّ واحدٍ من عملة التحويل، وكم كان سعر المنصّة يوم سُجّل. */
    received_rate: number | null;
    platform_rate: number | null;
    platform_rate_on: string | null;
    rate_doubt?: RateDoubt | null;
    /** ما يُقبل من فرقٍ عن سعر المنصّة بلا سؤال: 0.03 ثلاثةٌ في المئة. */
    rate_tolerance?: number;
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
    /** أعاده البنك قبل أن يصل الجهة ولم يظهر كلّه في حسابنا، بعملة التحويل. */
    before_gap: number | null;
    /** أجزاء سنتٍ من تقريب الأنصبة إلى أسفل: لا صاحب لها، ولا تُبقي التحويل مفتوحاً. */
    remainder?: number | null;
    /** ما عند الجهة ولا صاحب له ويُطلب إعادته: الرقم الذي تراه الجهة نفسه، محسوباً في القاعدة وحدها. */
    leftover: number | null;
    /** ما يُسجَّل الآن عائداً على التحويل كلّه، بعملته. `null` حين لا شيء، أو لم يحن. */
    back: { amount: number; currency: string } | null;
  } | null;
  returns: TransferReturn[];
  ready_left_out: number;
  changed: number;
  corrections: { line_no: number; amount: number }[];
  can: BatchCan;
  steps: { step: StepKey; at: string; mine: boolean; who?: string | null }[];
  why: Record<WhyKey, TransferCode | null>;
  /** أكثر ما قد يصل الجهة بعملة التحويل. */
  expected: number | null;
  not_sent: Said | null;
  accepted: Said | null;
  named: { prepare: string[]; approve: string[]; confirm: string[] } | null;
  /** من كتب سعر المنصّة الذي يُقاس به ما وصل. */
  rate_by?: string | null;
  /** ما يراه من يقبل قبل أن يقبل: لِمَ، وكم كان المكتوب قبله، ومن أخذ أكثر من نصيبه، وكم صفّاً يقلّ نصيبه أو لا يصله شيء. */
  asks?: {
    why: Waits;
    before: number | null;
    over: { line_no: number; handed: number; share: number }[];
    less: number;
    empty: number;
    /** قُبل هذا المبلغ نفسه من قبل. */
    same?: boolean;
    /** بصمةُ ذلك كلّه: تعود مع القبول. */
    view?: string;
  } | null;
  /** تسليماتٌ سبقت الأخير، برقم الصفّ. */
  parts?: Record<string, (HandedPart & { id: string; currency: string })[]> | null;
  refs: Record<
    string,
    {
      code: string;
      orphan?: string;
      payment?: string | null;
      guest?: string | null;
      /** فتح القارئ إيصال هذا الصفّ كما هو الآن. */
      seen?: boolean;
      /** من أكّد وصوله، للمشرف وحده. */
      confirmed_by?: string | null;
    }
  >;
};

export type OrgRow = {
  id: string;
  line_no: number;
  child: string;
  month: string;
  amount: number;
  due: number | null;
  step: RowStep;
  /** مبلغُ الخطوة. `null` حين لا يُعرف: لم يُقبل ما وصل. */
  ask: number | null;
  status: RowStatus;
  handed_on: string | null;
  handed_amount: number | null;
  handed_currency: string | null;
  slip: boolean;
  slip_refused?: string | null;
  problem: HandoverProblem | null;
  return_pending: boolean;
  /** سُلّم أقلّ من نصيبٍ كان معروفاً يومها. تقوله القاعدة، ولا يُحسب هنا. */
  short: boolean;
  /** ما بقي لأسرةٍ سُلّم لها من قبل. */
  more: number | null;
  rest?: RestState | null;
  parts: HandedPart[];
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
  /** المُرسل ناقصاً ما أعاده البنك قبل أن يصل الجهة. */
  expected: number;
  /** ينتظر ما وصل من يقبله: لا نصيب يُعرض، ولا يُبدأ تسليمٌ جديد، وما سُلّم يُكتب. */
  waits: Waits | null;
  /** ما بقي ممّا وصل بعد ما كُتب تسليمُه وما عاد. */
  left: number | null;
  undistributed: number | null;
  /** ما يُطلب إعادته: لا نصيب من لم يكتمل تسليمُه ولا باقي التقريب. */
  leftover: number | null;
  closed: boolean;
  rows: OrgRow[];
  not_in: string[];
};

/* ── الحساب ─────────────────────────────────────────────────────────── */

/** أصغرُ جزءٍ تكتبه عملة: ألفُ الدينار. فلا يضيع من 1.125 شيء، ولا تزيد ثلاثة عشر عُشراً هللةً. */
const mils = (n: number | string | null | undefined) => Math.round(Number(n ?? 0) * 1000);
export const addMoney = (values: (number | string | null | undefined)[]) =>
  values.reduce<number>((a, v) => a + mils(v), 0) / 1000;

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
    adds: mils(paid) - mils(held) - mils(refunded) - mils(fee) === mils(total),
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
  /** «7 من 20» في التسليم والتأكيد: ما سُلّم وما أُكّد فعلاً. */
  done?: number;
  of?: number;
  /** وما عاد ماله، وما يُحفظ لأسرةٍ لم يُوصل إليها: ليسا تسليماً. */
  back?: number;
  kept?: number;
};

/** محفوظٌ عند الجهة حتى تصل إلى أسرته: نصيبُه كلّه، أو باقيه. */
export const keptFor = (r: LineRow) => r.step === "waits";
/** صفٌّ ينتظر الجهة: لم يُسلَّم، أو نقص، أو رُدّت صورته، أو زاد نصيبُه بعد تسليمه. */
const orgOwes = (r: LineRow) =>
  ["arrive", "hand", "photo"].includes(r.step) ||
  (r.step === "accept" && r.status !== "returned" && r.handed_on === null) ||
  (r.step === "check" && !r.rest && (r.more ?? 0) > 0);

/** سطر الخطوات السبع: ما تمّ ومن عمله ومتى، وواحدةٌ فقط هي «الآن». */
export function batchSteps(s: BatchScreen): StepView[] {
  const by = new Map(s.steps.map((x) => [x.step as StepName, x]));
  const rows = s.lines.flatMap((l) => (l.row ? [l.row] : []));
  const of = rows.length;
  const back = rows.filter((r) => r.status === "returned").length;
  const kept = rows.filter(keptFor).length;
  const delivered = rows.filter((r) => r.status === "delivered").length;
  const count = {
    handed: rows.filter(
      (r) =>
        r.status === "delivered" || (r.status !== "returned" && r.handed_on !== null && !r.short),
    ).length,
    confirmed: delivered,
  };
  const finished = {
    handed: rows.filter((r) => !orgOwes(r)).length,
    confirmed: rows.filter(
      (r) => r.status !== "transferred" && (r.rest !== "stuck" || r.step === "done"),
    ).length,
  };
  let open = s.batch.status === "cancelled" || s.batch.closed_at !== null;
  return STEP_ORDER.map((step): StepView => {
    const counted = step === "handed" || step === "confirmed";
    const hit = by.get(step);
    const done = counted ? of > 0 && finished[step] === of : hit !== undefined;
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
      ...(counted &&
        of > 0 && { done: count[step], of, ...(back && { back }), ...(kept && { kept }) }),
    };
  });
}

export type NextAction =
  | "refresh" // تغيّرت القائمة: تُحدَّث قبل الإرسال
  | "submit"
  | "send_back" // تغيّرت بعد الإرسال: تُعاد إلى من جهّزها
  | "authorise"
  | "recheck" // اعتمدها، ثم قال غيره إن المال لم يخرج
  | "record"
  | "record_for" // من اعتمدها لم يعد يستطيع، فيسجّله مسمّى غيره بسبب
  | "confirm"
  | "absent" // لم تصل الجهة إلى أسرة: أيُنتظر لها؟ ولا إيصال يُفتح
  | "decide_return"
  | "decide_shortfall"
  | "accept" // وصل ناقصاً أو على غير سعره
  | "shortfall" // عاد نصيب طفلٍ ناقصاً
  | "child_left" // لم يعد الطفل عند الجهة: يُسجَّل ما عاد من نصيبه
  | "remainder" // بقي مالٌ عند الجهة بعد أن استقرّ كلّ صفّ
  | "wait_submit"
  | "wait_authorise"
  | "wait_record"
  | "wait_received"
  | "wait_accept"
  | "wait_handover"
  | "wait_confirm"
  | "wait_absent"
  | "wait_return"
  | "wait_shortfall"
  | "wait_remainder"
  | "settings_changed"
  | "closed"
  | "cancelled";
/** `why`: لِمَ لا يعمل القارئ هذه الخطوة بنفسه، حين تنتظر غيره. */
export type Next = { action: NextAction; count?: number; why?: TransferCode | null };

/** ما وصل ناقصاً أو على غير سعره لا يُؤكَّد عليه تسليمٌ حتى يُقبل: لا يُعرف نصيب أحد. */
const waiting = (s: Pick<BatchScreen, "batch">) =>
  ["short", "unverified"].includes(s.batch.received_state ?? "");

/**
 * ما وصل بعملةٍ أخرى مقيساً على سعر المنصّة: كم كان يجب أن يصل، والفرق بالعملتين، ونسبته. سالبٌ حين نقص.
 * `null` حين وصل بعملته نفسها، أو لا سعر عندنا.
 */
export function rateGap(s: Pick<BatchScreen, "batch" | "expected">): {
  should: number;
  rate: number;
  platform: number;
  diff: number;
  diffSent: number;
  percent: number;
} | null {
  const b = s.batch;
  const sent = s.expected ?? b.total ?? 0;
  if (
    b.received_amount === null ||
    !b.received_currency ||
    b.received_currency === b.currency ||
    !b.platform_rate ||
    sent <= 0
  )
    return null;
  const at = 10 ** moneyScale(b.received_currency);
  const should = Math.round(sent * b.platform_rate * at) / at;
  const diff = (mils(b.received_amount) - mils(should)) / 1000;
  return {
    should,
    rate: b.received_amount / sent,
    platform: b.platform_rate,
    diff,
    diffSent: Math.round((diff / b.platform_rate) * 100) / 100,
    percent: Math.round((diff / should) * 1000) / 10,
  };
}

/** صفوفٌ يُحسم ناقصُها في بطاقة الخطوة: عاد نصيبها أو باقيه ناقصاً، أو لم يصل منه شيء. */
export const shortRows = (s: Pick<BatchScreen, "lines">) =>
  s.lines.filter((l) => l.row && ["gap", "empty"].includes(l.row.step));

/** خطوةٌ واحدة في كلّ لحظة: ما يعمله القارئ الآن، أو من ينتظره التحويل. */
export function nextAction(s: BatchScreen): Next {
  const { status, received_state: arrived } = s.batch;
  if (status === "cancelled") return { action: "cancelled" };
  if (status === "draft") {
    if (s.why.submit === "settings_changed") return { action: "settings_changed" };
    if (!s.can.submit) return { action: "wait_submit", why: s.why.submit };
    if (s.changed > 0 || s.ready_left_out > 0)
      return { action: "refresh", count: Math.max(s.changed, s.ready_left_out) };
    return { action: "submit" };
  }
  if (status === "submitted") {
    // المال الذي خرج أولى بالسؤال من أيّ تغيّرٍ بعده.
    if (s.can.record) return { action: "recheck" };
    if (s.why.authorise === "settings_changed") return { action: "settings_changed" };
    if (s.changed > 0 && s.can.return) return { action: "send_back", count: s.changed };
    if (s.can.authorise && !s.why.authorise) return { action: "authorise" };
    return { action: "wait_authorise", why: s.why.authorise };
  }
  if (status === "authorised") {
    if (!s.can.record) return { action: "wait_record", why: s.why.record };
    return { action: s.can.record_reason ? "record_for" : "record" };
  }

  const rows = s.lines.flatMap((l) => (l.row ? [l.row] : []));
  const pending = s.returns.filter((r) => r.state === "proposed");
  // نصيبُ أسرةٍ كانت تنتظر قد يعود بعد أن اكتمل التحويل، فلا يُقال «اكتمل» وقرارٌ عليه ينتظر.
  if (s.batch.closed_at && pending.length === 0) return { action: "closed" };
  const canConfirm = s.can.confirm && !s.why.confirm;
  const decide = pending.filter((r) => !r.mine && r.ready);
  const onlyShort = (list: TransferReturn[]) => list.every((r) => r.kind === "shortfall");
  if (canConfirm && decide.length > 0)
    return {
      action: onlyShort(decide) ? "decide_shortfall" : "decide_return",
      count: decide.length,
    };
  // حالُ كلّ صفّ من القاعدة: هنا تُرتَّب الخطوات ولا يُستنتج دورُ أحد.
  const at = (step: RowStep) => rows.filter((r) => r.step === step).length;
  const slips = at("check");
  const absent = at("absent");
  if (slips > 0 && canConfirm) return { action: "confirm", count: slips };
  if (absent > 0 && canConfirm) return { action: "absent" };
  if (s.can.accept_received) return { action: "accept" };
  if (waiting(s)) return { action: "wait_accept" };
  if (slips > 0) return { action: "wait_confirm", count: slips, why: s.why.confirm };
  if (absent > 0) return { action: "wait_absent", why: s.why.confirm };
  if (pending.length > 0)
    return { action: onlyShort(pending) ? "wait_shortfall" : "wait_return", count: pending.length };
  if (at("arrive") > 0) return { action: "wait_received" };
  // من غادر، ومن لم يصل من نصيبه شيء، لا ينتظران أحداً: يُحسم أمرهما والبقيّةُ تُسلَّم.
  const approver = s.can.propose_return;
  if (approver && at("left") > 0) return { action: "child_left", count: at("left") };
  if (approver && at("empty") > 0) return { action: "shortfall", count: shortRows(s).length };
  const owes = rows.filter(orgOwes).length;
  if (owes > 0) return { action: "wait_handover", count: owes };
  if (!approver) return { action: "wait_remainder" };
  return at("gap") > 0
    ? { action: "shortfall", count: at("gap") }
    : { action: s.account?.back ? "remainder" : "wait_remainder" };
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

/** أطفال هذه الأسطر: لطفلٍ واحد شهران في تحويلٍ واحد، ورمز ملفّه يميّزه عمّن له اسمه. */
export function childrenIn(lines: BatchLine[], refs: BatchScreen["refs"]): number {
  return new Set(lines.map((l) => refs[l.id]?.code ?? l.child)).size;
}

/* ── اليوم والشهر والمبلغ المكتوب ───────────────────────────────────── */

export { riyadhToday } from "@/lib/format";

/** هذا الشهر وما قبله، الأحدث أوّلاً: «2026-12». */
export function recentMonths(today: string, n: number): string[] {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - i, 1));
    return d.toISOString().slice(0, 7);
  });
}

/* رابطٌ إلى قسم «المحجوز» في دولةٍ بعينها، من شاشةٍ أخرى: `/admin?tab=transfers#held-SN`. */
export const heldHash = (country: string) => `held-${country}`;
export const heldCountry = (hash: string) => /^#?held-([A-Z]{2})$/.exec(hash)?.[1] ?? "";

export const MONEY_INPUT = /^\d{1,9}(\.\d{1,3})?$/;
/** ما كُتب باليد مبلغاً: يُقبل الفاصل للآلاف ويُسقط، والباقي بخانات عملته على الأكثر. `null` لما سواه. */
export function readMoney(text: string, currency: string): string | null {
  const t = text
    .trim()
    .replace(/[\s\u066C]/g, "")
    .replace(/,(?=\d{3}(\D|$))/g, "");
  const places = t.split(".")[1]?.length ?? 0;
  return MONEY_INPUT.test(t) && places <= moneyScale(currency) && Number(t) > 0 ? t : null;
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

/**
 * ما يقوله مكان الصورة. `asked` ضغطةُ حفظٍ جاءت بلا صورة: تُسقطها الصورة الجاهزة، وتؤجّلها صورةٌ
 * ما زالت تُجهَّز، فلا يُقال «تنقصه الصورة» لمن اختارها.
 */
export type PhotoState = "ready" | "preparing" | "missing" | "empty";
export function photoState(p: { shot: boolean; preparing: boolean; asked: boolean }): PhotoState {
  if (p.preparing) return "preparing";
  if (p.shot) return "ready";
  return p.asked ? "missing" : "empty";
}

/* ── الجهة: صفّاً صفّاً ─────────────────────────────────────────────── */

export type OrgRowState =
  | "todo"
  | "refused"
  | "short"
  | "more"
  | "rest"
  | "empty"
  | "sent"
  | "problem"
  | "confirmed"
  | "waiting"
  | "returned"
  | "return_pending";
/** ما ينقصه فعلٌ من الجهة: لم يُسجَّل، أو أُعيد إيصاله، أو سُلّم أقلّ من المستحقّ، أو زاد نصيبه بعد تسليمه. */
const ORG_TODO: OrgRowState[] = ["todo", "refused", "short", "more"];
/** ما وصل ينتظر من يقبله: لا يُطلب تسليمٌ جديد. وإيصالٌ رُدّ يُصوَّر من جديد. */
const orgAsks = (r: OrgRow) => r.step !== "accept" && ORG_TODO.includes(orgRowState(r));

/** حالة صفّ الطفل بكلمة الجهة: من خطوته في القاعدة. */
export function orgRowState(r: OrgRow): OrgRowState {
  if (r.status === "returned") return "returned";
  const handed = r.handed_on !== null;
  switch (r.step) {
    case "decide":
      return "return_pending";
    case "photo":
      return "refused";
    case "hand":
      return !handed ? "todo" : r.short ? "short" : "more";
    case "absent":
    case "left":
    case "gap":
      return handed ? "rest" : "problem";
    case "empty":
      return "empty";
    case "waits":
      return "waiting";
    case "done":
      return "confirmed";
    default:
      if (!handed) return "todo";
      if (r.rest) return "rest";
      return (r.more ?? 0) > 0 ? "more" : "sent";
  }
}
/** كم تُسلّم الجهة في هذه الخطوة، أو كم في الإيصال الذي يُعاد تصويره. `null` حين لا يُعرف. */
export const toHand = (r: OrgRow) => (r.step === "photo" || r.handed_on === null ? r.ask : r.more);
/** ما في الإيصال الأخير وحده: المجموع ناقصاً ما سُلّم قبله. */
export const lastHanded = (total: number | null, parts: { amount: number }[] | undefined) =>
  (mils(total) - (parts ?? []).reduce((a, p) => a + mils(p.amount), 0)) / 1000;

/** بعد حفظ صفّ: التالي الذي ينقصه شيء، بعده ثم من أوّل القائمة. الصفّ نفسه لا يعود فوراً. */
export function nextOrgRow(b: Pick<OrgBatch, "rows">, after: string): string | null {
  const at = b.rows.findIndex((r) => r.id === after);
  const order = [...b.rows.slice(at + 1), ...b.rows.slice(0, Math.max(at, 0))];
  return order.find(orgAsks)?.id ?? null;
}

export type OrgProgress = {
  done: number;
  of: number;
  /** عدد ما ينقصه فعلٌ من الجهة الآن. */
  left: number;
  nextId: string | null;
};
export function orgProgress(b: Pick<OrgBatch, "rows">): OrgProgress {
  const need = b.rows.filter(orgAsks);
  return {
    done: b.rows.filter((r) => !ORG_TODO.includes(orgRowState(r))).length,
    of: b.rows.length,
    left: need.length,
    nextId: need[0]?.id ?? null,
  };
}

/** نقص في الطريق إلى الجهة بعملة التحويل نفسها. بعملةٍ أخرى لا يُطرح مبلغٌ من مبلغ. */
export const orgMissing = (
  b: Pick<OrgBatch, "received_amount" | "received_currency" | "currency" | "expected">,
): number =>
  b.received_amount !== null && b.received_currency === b.currency
    ? Math.max(mils(b.expected) - mils(b.received_amount), 0) / 1000
    : 0;

/** أسرٌ لم يُوصل إليها: نصيبها عند الجهة، ويُسجَّل تسليمه ولو اكتمل التحويل. */
export const orgKept = (b: Pick<OrgBatch, "rows">) =>
  b.rows.filter((r) => orgRowState(r) === "waiting");

/** ما عاد من التحويل إلى الندوة: لم يصل أحداً، فلا يُعدّ مكتملاً كغيره. */
export const orgReturned = (b: Pick<OrgBatch, "rows">) =>
  b.rows.filter((r) => orgRowState(r) === "returned").reduce((a, r) => a + mils(r.amount), 0) /
  1000;
