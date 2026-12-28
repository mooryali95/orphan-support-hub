/**
 * سير التذاكر وحماية الطفل: الأنواع، ومواعيد SLA بساعات العمل، وقناع العنوان، وترجمة
 * رموز الرفض. صافٍ بلا شبكة (tickets.test.ts)، ويطابق الهجرة
 * 20261224102000_contact_center_ticket_workflow.sql. الصلاحية والنطاق في القاعدة وحدها.
 */

export const TICKET_VIEWS = [
  "unassigned",
  "mine",
  "open",
  "breached",
  "closed",
  "safeguarding",
] as const;
export type TicketView = (typeof TICKET_VIEWS)[number];

export const SETTABLE_STATUSES = ["open", "pending", "waiting_contact"] as const;
export type SettableStatus = (typeof SETTABLE_STATUSES)[number];
export type TicketStatus = SettableStatus | "resolved" | "spam";

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** duplicate يأتي من الدمج وحده. */
export const CLOSE_REASONS = [
  "answered",
  "no_response",
  "spam",
  "out_of_scope",
  "escalated_external",
] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

export const ESCALATION_TARGETS = [
  "wamy_safeguarding_lead",
  "country_office_lead",
  "child_services",
  "police",
  "other",
] as const;
export type EscalationTarget = (typeof ESCALATION_TARGETS)[number];

export type Category = "payment" | "claim" | "report" | "complaint" | "safeguarding" | "general";

export type Breach = { first_response: boolean; resolution: boolean; escalation: boolean };

export type TicketRow = {
  id: string;
  status: TicketStatus;
  priority: Priority;
  category: Category;
  country: string | null;
  assigned: boolean;
  assigned_to_me: boolean;
  subject_masked: string | null;
  channel: "email" | "form";
  created_at: string;
  first_response_due: string;
  resolve_due: string;
  first_responded_at: string | null;
  resolved_at: string | null;
  merged_into: string | null;
  close_reason: string | null;
  breach: Breach;
  /** طلب صاحب البلاغ محو بياناته، والنصّ باقٍ ينتظر مسؤول الحماية (20261230120000). */
  erasure_waiting: boolean;
  /** سُجّل تصعيده، ورقمُه الذي يحمله من أبلغ. */
  escalated: boolean;
  ref: string | null;
};

/** ما ينتظر مسؤول الحماية: بلاغٌ لم يُجَب ولم يُصعَّد، أو طلب محوٍ لم يُحسم. */
export const officerWaiting = (rows: TicketRow[]) =>
  rows.filter(
    (r) =>
      r.erasure_waiting || (!isClosed(r.status) && r.first_responded_at === null && !r.escalated),
  ).length;

export type TicketMessage = {
  id: string;
  direction: "in" | "out" | "note";
  channel: string;
  at: string;
  sender_verified: boolean;
  mine: boolean;
  from_merged: boolean;
  attachments: number;
  body: string | null;
};

export type TicketDetail = Omit<TicketRow, "subject_masked"> & {
  contact_id: string;
  subject: string | null;
  escalated_at: string | null;
  can_act: boolean;
  body_withheld: boolean;
  messages: TicketMessage[];
  events: {
    type: string;
    at: string;
    mine: boolean;
    data: Record<string, string | number | boolean | null>;
  }[];
  escalations:
    | { to: EscalationTarget; reference: string | null; note: string; at: string; mine: boolean }[]
    | null;
};

export type OfficerRow = {
  user_id: string;
  email_masked: string | null;
  granted_at: string;
  active: boolean;
  me: boolean;
};

/** طلبُ تغييرٍ ينتظر مديراً غير طالبه وغير المعنيّ به. */
export type OfficerRequest = {
  id: string;
  wants: boolean;
  reason: string;
  at: string;
  subject: string;
  by: string;
  mine: boolean;
  about_me: boolean;
};

/**
 * من يصلح للتكليف، ومن غاب لأنّه بلا عاملٍ ثانٍ، واسم كلّ من في القائمتين بمعرّفه، وما ينتظر
 * الاعتماد، وكم مسؤولاً يستطيع فتح الطابور الآن.
 */
export type OfficerCandidates = {
  people: { user_id: string; name: string | null; email_masked: string }[];
  no_factor: number;
  names: Record<string, string>;
  requests: OfficerRequest[];
  active: number;
};

export const TICKET_ERRORS = [
  "not_found",
  "forbidden",
  "bad_input",
  "bad_status",
  "bad_priority",
  "bad_reason",
  "bad_note",
  "bad_merge",
  "bad_assignee",
  "ticket_closed",
  "escalation_required",
  "safeguarding_urgent",
  "safeguarding_not_spam",
  "not_safeguarding",
  "not_self",
  "not_admin",
  "bad_template",
  "bad_body",
  "reply_cap",
  "mfa_required",
  "no_erasure_request",
  "close_first",
  "already_officer",
  "not_officer",
  "last_officer",
  "already_asked",
  "same_person",
] as const;
export type TicketError = (typeof TICKET_ERRORS)[number] | "failed";

export const ticketError = (e: string): TicketError =>
  (TICKET_ERRORS as readonly string[]).includes(e) ? (e as TicketError) : "failed";

/** ساعات SLA [أول رد، الحل]، تطابق cc_sla_hours. */
export function slaHours(category: Category, priority: Priority): [number, number] {
  if (category === "safeguarding") return [1, 24];
  if (priority === "urgent") return [4, 24];
  if (priority === "high") return [8, 48];
  if (priority === "low") return [48, 120];
  return [24, 72];
}

/** الرياض +٠٣:٠٠ بلا توقيت صيفي. */
const RIYADH_MS = 3 * 3600_000;
const DAY_MS = 86_400_000;

/**
 * إضافة ساعات عمل: الأحد إلى الخميس، من ٨ إلى ١٦ بتوقيت الرياض، بلا عطل رسمية.
 * تطابق cc_business_add.
 */
export function businessAdd(start: Date, hours: number): Date {
  // وقتٌ لا يُحسب يعود كما هو: الحلقة على NaN لا تنتهي.
  if (hours <= 0 || Number.isNaN(start.getTime())) return new Date(start);
  let t = start.getTime() + RIYADH_MS; // وقت الرياض المحلي ممثّلاً بـ UTC
  let left = hours * 3600_000;
  for (;;) {
    const day = Math.floor(t / DAY_MS) * DAY_MS;
    const dow = new Date(day).getUTCDay();
    const open = day + 8 * 3600_000;
    const close = day + 16 * 3600_000;
    const workday = dow <= 4;
    if (workday && t >= open && t < close) {
      const take = Math.min(left, close - t);
      t += take;
      left -= take;
      if (left <= 0) break;
    } else if (workday && t < open) {
      t = open;
    } else {
      t = day + DAY_MS + 8 * 3600_000;
    }
  }
  return new Date(t - RIYADH_MS);
}

/** المواعيد: حماية الطفل والعاجل بساعات الساعة، وما عداهما بساعات العمل. */
export function slaDue(from: Date, category: Category, priority: Priority): [Date, Date] {
  const [a, b] = slaHours(category, priority);
  if (category === "safeguarding" || priority === "urgent") {
    return [new Date(from.getTime() + a * 3600_000), new Date(from.getTime() + b * 3600_000)];
  }
  return [businessAdd(from, a), businessAdd(from, b)];
}

/** قناع العنوان: كل كلمة حرفها الأول ثم نقاط (١ إلى ٣). يطابق cc_mask_text. */
export function maskText(s: string | null | undefined): string | null {
  const words = (s ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return words
    .map((w) => {
      const chars = Array.from(w);
      return chars[0] + "•".repeat(Math.min(Math.max(chars.length - 1, 1), 3));
    })
    .join(" ");
}

/** الموعد التالي الذي يهمّ: الرد الأول ما لم يأتِ، ثم الحل. */
export function nextDue(
  row: Pick<TicketRow, "first_responded_at" | "first_response_due" | "resolve_due">,
): {
  kind: "first_response" | "resolution";
  at: string;
} {
  return row.first_responded_at === null
    ? { kind: "first_response", at: row.first_response_due }
    : { kind: "resolution", at: row.resolve_due };
}

export const isBreached = (b: Breach): boolean => b.first_response || b.resolution || b.escalation;

export const isClosed = (s: TicketStatus): boolean => s === "resolved" || s === "spam";

/** ردّ جاهز مشترك: نص بلا متغيرات، عام أو لدولة. يطابق cc_saved_replies. */
export type SavedReply = {
  id: string;
  title: string;
  body_ar: string;
  body_en: string | null;
  country: string | null;
  can_edit: boolean;
  updated_at: string;
};

/** نتيجة الرد من التذكرة: البوابة قد تمنعه (skipped) فلا تُسجَّل رسالة صادرة. */
export type ReplyResult = { state: string; reason: string | null; message: string | null };

/** تذكرة في بطاقة الجهة: عنوان مقنّع بلا نص. */
export type ContactTicket = Pick<
  TicketRow,
  | "id"
  | "status"
  | "priority"
  | "category"
  | "country"
  | "subject_masked"
  | "created_at"
  | "merged_into"
  | "close_reason"
  | "breach"
>;

export const REPLY_MAX = 5000;

/** النص الحرّ والردود الجاهزة بلا متغيرات قالب: القاعدة ترفض «{{». */
export const hasTemplateVariable = (s: string): boolean => s.includes("{{");

export type TicketFilters = {
  country: string | "all";
  status: TicketStatus | "all";
  priority: Priority | "all";
  breachOnly: boolean;
};

export const NO_FILTERS: TicketFilters = {
  country: "all",
  status: "all",
  priority: "all",
  breachOnly: false,
};

/** مرشّحات فوق العرض المجلوب (حتى ١٠٠ تذكرة)؛ النطاق يبقى في القاعدة. */
export function filterTickets<
  R extends Pick<TicketRow, "country" | "status" | "priority" | "breach">,
>(rows: readonly R[], f: TicketFilters): R[] {
  return rows.filter(
    (r) =>
      (f.country === "all" || r.country === f.country) &&
      (f.status === "all" || r.status === f.status) &&
      (f.priority === "all" || r.priority === f.priority) &&
      (!f.breachOnly || isBreached(r.breach)),
  );
}

/** الدول الظاهرة في العرض، مرتّبة، لقائمة المرشّح. */
export const countriesOf = (rows: readonly Pick<TicketRow, "country">[]): string[] =>
  [...new Set(rows.map((r) => r.country).filter((c): c is string => c !== null))].sort();

/** نص الرد الجاهز بلغة الجهة، والعربية حين تغيب الإنجليزية. */
export const savedReplyText = (
  r: Pick<SavedReply, "body_ar" | "body_en">,
  locale: string,
): string => (locale === "en" && r.body_en ? r.body_en : r.body_ar);

/** حدود سبب رفع التذكرة إلى طابور الحماية، تطابق cc_ticket_flag_safeguarding. */
export const FLAG_REASON_MIN = 10;
export const FLAG_REASON_MAX = 500;

/**
 * الرفع إلى الحماية باتجاه واحد ولكل من يرى التذكرة (حتى المشاهد)، فلا يبقى إفصاح
 * عن أذى لطفل في طابور الدولة لأن من رآه لا يملك العمل عليه.
 */
export function canFlagSafeguarding(d: { category: string; merged_into: string | null }): boolean {
  return d.category !== "safeguarding" && d.merged_into === null;
}

export function flagReasonOk(reason: string): boolean {
  const n = reason.trim().length;
  return n >= FLAG_REASON_MIN && n <= FLAG_REASON_MAX;
}
