import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import SavedReplies from "@/components/admin/contact-center/SavedReplies";
import { TicketReply } from "@/components/admin/contact-center/TicketReply";
import { PanelState } from "@/components/admin/PanelState";
import { Name } from "@/components/kit/Name";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CLOSE_REASONS,
  ESCALATION_TARGETS,
  PRIORITIES,
  SETTABLE_STATUSES,
  NO_FILTERS,
  TICKET_VIEWS,
  FLAG_REASON_MAX,
  canFlagSafeguarding,
  countriesOf,
  flagReasonOk,
  filterTickets,
  isBreached,
  isClosed,
  nextDue,
  type CloseReason,
  type EscalationTarget,
  type OfficerRequest,
  type Priority,
  type TicketError,
  type TicketFilters,
  type TicketStatus,
  type TicketView,
} from "@/lib/contact-center/tickets";
import {
  addTicketNote,
  amSafeguardingOfficer,
  assignTicket,
  closeTicket,
  decideSafeguardingOfficer,
  escalateSafeguarding,
  flagSafeguarding,
  getTicket,
  listOfficerCandidates,
  listSafeguardingOfficers,
  listTickets,
  mergeTicket,
  setSafeguardingOfficer,
  setTicketPriority,
  setTicketStatus,
  settleErasure,
} from "@/lib/contact-center/tickets.functions";
import { isolate } from "@/lib/format";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/TicketQueue", {
  ar: {
    title: "التذاكر",
    lead: "العنوان في القائمة مقنّع لأن الوارد قد يحمل اسم طفل، ونص الرسالة لا يظهر إلا في عرض التذكرة لمن يملك العمل عليها. مواعيد SLA بساعات العمل (الأحد إلى الخميس، 8 إلى 16 بتوقيت الرياض)، وحماية الطفل والعاجل بساعات الساعة.",
    views: {
      unassigned: "غير مسندة",
      mine: "لي",
      open: "مفتوحة",
      breached: "تجاوزت SLA",
      closed: "مغلقة",
      safeguarding: "حماية الطفل",
    } as Record<TicketView, string>,
    none: "لا تذاكر في هذا العرض.",
    filters: "تصفية العرض",
    filtersNote: "التصفية داخل العرض المحمّل (حتى 100 تذكرة).",
    country: "الدولة",
    all: "الكل",
    breachOnly: "تجاوزت SLA فقط",
    noMatch: "لا تذاكر تطابق التصفية.",
    clear: "امسح التصفية",
    thread: "المحادثة",
    you: "أنت",
    verified: "المرسل مُثبت",
    unverified: "المرسل غير مُثبت",
    attachments: "مرفقات لم تُحفظ",
    statuses: {
      open: "مفتوحة",
      pending: "معلّقة",
      waiting_contact: "بانتظار الجهة",
      resolved: "مغلقة",
      spam: "مزعجة",
    } as Record<TicketStatus, string>,
    priorities: { low: "منخفضة", normal: "عادية", high: "عالية", urgent: "عاجلة" } as Record<
      Priority,
      string
    >,
    categories: {
      payment: "دفع",
      claim: "ربط",
      report: "تقرير",
      complaint: "شكوى",
      safeguarding: "حماية الطفل",
      general: "عام",
    } as Record<string, string>,
    breached: "تجاوز",
    due: "الموعد",
    firstResponse: "أول رد",
    resolution: "الحل",
    open: "افتح",
    close: "إغلاق العرض",
    withheld: "النص محجوب عن دورك.",
    merged: "من تذكرة مدموجة",
    note: "ملاحظة داخلية (لا تُرسل أبداً)",
    addNote: "أضف الملاحظة",
    assignMe: "أسندها لي",
    unassign: "ألغِ الإسناد",
    status: "الحالة",
    priority: "الأولوية",
    mergeInto: "ادمجها في تذكرة (المعرّف)",
    merge: "ادمج",
    closeWith: "أغلق بسبب",
    closeBtn: "أغلق",
    escalate: "سجل التصعيد (إلزامي قبل الإغلاق)",
    escalateTo: "إلى",
    reference: "المرجع (اختياري)",
    escalateNote: "ما الذي أُبلغ ومتى (عشرة أحرف على الأقل)",
    escalateBtn: "سجّل التصعيد",
    escalations: "التصعيدات",
    flag: "ارفعها إلى طابور حماية الطفل",
    flagLead:
      "إن ذكرت الرسالة أذى لطفل أو خطراً عليه فارفعها الآن. الرفع باتجاه واحد: تصير عاجلة، ويُلغى إسنادها، وتخرج من طابور الدولة فلا تراها بعدها، ويُسجَّل السبب باسمك.",
    flagReason: "السبب (عشرة أحرف على الأقل)",
    flagBtn: "ارفعها إلى الحماية",
    flagged: "رُفعت إلى طابور الحماية، وصارت لمسؤول الحماية وحده.",
    erasure: "طلب محو ينتظر قرارك",
    erasureLead:
      "طلب صاحب هذا البلاغ محو بياناته، ومُحي ما سواه. نص البلاغ باقٍ حتى تقرر: يبقى ما دام الطفل يحتاج إليه، أو يُمحى نصه وعنوانه بعد إغلاق التذكرة ولا يُستعاد.",
    erasureReason: "سبب القرار (عشرة أحرف على الأقل)",
    erasureKeep: "أبقِ البلاغ",
    erasurePurge: "امحُ نص البلاغ",
    erasureSure: "أفهم أن محو النص نهائي",
    erasureCloseFirst: "المحو يُتاح بعد إغلاق التذكرة.",
    officers: "مسؤولو الحماية",
    officersLead:
      "المسؤول مديرٌ يقرأ بلاغات الحماية ويتابعها. تغييره يطلبه مديرٌ بسببٍ مكتوب ويعتمده مديرٌ آخر، وكلّ ذلك يُسجَّل. وفرق الدول لا ترى هذه البلاغات.",
    officerFew: "مسؤولٌ واحد لا يكفي: إن غاب بقيت البلاغات بلا قارئ. كلّف مديراً ثانياً.",
    officerZero: "لا أحد يقرأ البلاغات الآن. أوّل تكليفٍ يقع في الحال بلا اعتماد.",
    officerLast: "آخر مسؤول، فلا يُسحب قبل أن يُكلَّف غيره.",
    officerAsks: "ينتظر اعتماد مديرٍ آخر",
    askGrant: (who: string) => `تكليف ${who}`,
    askRevoke: (who: string) => `سحب تكليف ${who}`,
    askBy: (who: string) => `طلبه ${who}`,
    askMine: "أنت من طلبه، فيعتمده مديرٌ آخر. ولك أن تسحبه.",
    askAboutMe: "هذا الطلب عنك، فيقرّره مديرٌ آخر.",
    askReason: "سبب قرارك (خمسة أحرف على الأقل)",
    askApprove: "اعتمد",
    askReject: "ارفض",
    askWithdraw: "اسحب الطلب",
    asked: "أُرسل الطلب، ويقع حين يعتمده مديرٌ آخر.",
    askGrantBtn: "اطلب تكليفه",
    askRevokeBtn: "اطلب سحب تكليفه",
    reportRef: "رقم البلاغ",
    officerPick: "المدير",
    officerAccount: "أدخل رمز الخطوة الثانية من حسابك",
    officerChoose: "اختر مديراً",
    officerNone: "لا مدير آخر يصلح للتكليف الآن.",
    officerNoFactor: pluralOf(
      {
        one: "مديرٌ واحد لا يظهر هنا لأنه لم يفعّل التحقّق بخطوتين من صفحة حسابه.",
        two: "مديران لا يظهران هنا لأنهما لم يفعّلا التحقّق بخطوتين من صفحة الحساب.",
        few: "{0} مديرين لا يظهرون هنا لأنهم لم يفعّلوا التحقّق بخطوتين من صفحة الحساب.",
        many: "{0} مديراً لا يظهرون هنا لأنهم لم يفعّلوا التحقّق بخطوتين من صفحة الحساب.",
        other: "{0} مدير لا يظهرون هنا لأنهم لم يفعّلوا التحقّق بخطوتين من صفحة الحساب.",
      },
      0,
      "ar",
    ),
    reason: "السبب",
    officerReason: "السبب (خمسة أحرف على الأقل)",
    grant: "كلّفه",
    active: "سارية",
    revoked: "مسحوبة",
    saved: "حُفظ.",
    dir: { in: "وارد", out: "صادر", note: "ملاحظة" } as Record<string, string>,
    reasons: {
      answered: "أُجيب",
      no_response: "بلا رد من الجهة",
      spam: "مزعج",
      out_of_scope: "خارج النطاق",
      escalated_external: "صُعّد إلى جهة خارجية",
      duplicate: "مكرر",
    } as Record<string, string>,
    targets: {
      wamy_safeguarding_lead: "مسؤول الحماية في الندوة",
      country_office_lead: "مدير مكتب الدولة",
      child_services: "خدمات رعاية الطفل الرسمية",
      police: "الشرطة",
      other: "أخرى",
    } as Record<EscalationTarget, string>,
    errors: {
      not_found: "غير موجود.",
      forbidden: "دورك لا يسمح بهذا الإجراء.",
      escalation_required: "سجّل التصعيد أولاً، فلا تُغلق تذكرة حماية بلا تصعيد.",
      safeguarding_urgent: "تذكرة الحماية عاجلة دائماً.",
      safeguarding_not_spam: "لا تُغلق تذكرة حماية كمزعجة.",
      bad_assignee: "هذا الحساب لا يملك العمل على التذكرة.",
      bad_merge: "الدمج للجهة نفسها وفي الطابور نفسه فقط.",
      ticket_closed: "التذكرة مغلقة.",
      bad_reason: "اكتب سبباً من عشرة أحرف على الأقل.",
      not_self: "لا تمنح العلامة لنفسك.",
      not_admin: "العلامة لحساب مدير فقط.",
      already_officer: "هذا المدير مسؤول حمايةٍ من قبل.",
      not_officer: "سُحب تكليف هذا المدير من قبل.",
      last_officer: "هو آخر مسؤول، ولا تبقى البلاغات بلا قارئ. كلّف غيره أوّلاً.",
      already_asked: "طُلب هذا من قبل، وينتظر اعتماد مديرٍ آخر.",
      same_person: "من طلب التغيير لا يعتمده.",
      mfa_required: "هذا القرار يلزمه الدخول بخطوتين.",
      no_erasure_request: "حُسم هذا الطلب من قبل.",
      close_first: "أغلق التذكرة أولاً، ثم امحُ نصها.",
      failed: "تعذّر الطلب.",
    } as Partial<Record<TicketError, string>>,
  },
  en: {
    title: "Tickets",
    lead: "Subjects are masked in the list because inbound text may carry a child's name, and message text shows only in the ticket view to roles that can work on it. SLA targets use business hours (Sunday to Thursday, 8 to 16 Riyadh time); safeguarding and urgent use clock hours.",
    views: {
      unassigned: "Unassigned",
      mine: "Mine",
      open: "Open",
      breached: "SLA breached",
      closed: "Closed",
      safeguarding: "Safeguarding",
    } as Record<TicketView, string>,
    none: "No tickets in this view.",
    filters: "Filter the view",
    filtersNote: "Filters apply within the loaded view (up to 100 tickets).",
    country: "Country",
    all: "All",
    breachOnly: "SLA breached only",
    noMatch: "No tickets match the filters.",
    clear: "Clear filters",
    thread: "Conversation",
    you: "You",
    verified: "Sender verified",
    unverified: "Sender not verified",
    attachments: "attachments not stored",
    statuses: {
      open: "Open",
      pending: "Pending",
      waiting_contact: "Waiting for contact",
      resolved: "Closed",
      spam: "Spam",
    } as Record<TicketStatus, string>,
    priorities: { low: "Low", normal: "Normal", high: "High", urgent: "Urgent" } as Record<
      Priority,
      string
    >,
    categories: {
      payment: "Payment",
      claim: "Claim",
      report: "Report",
      complaint: "Complaint",
      safeguarding: "Safeguarding",
      general: "General",
    } as Record<string, string>,
    breached: "Breached",
    due: "Due",
    firstResponse: "First response",
    resolution: "Resolution",
    open: "Open",
    close: "Close view",
    withheld: "Text is withheld from your role.",
    merged: "From a merged ticket",
    note: "Internal note (never sent)",
    addNote: "Add note",
    assignMe: "Assign to me",
    unassign: "Unassign",
    status: "Status",
    priority: "Priority",
    mergeInto: "Merge into ticket (id)",
    merge: "Merge",
    closeWith: "Close with reason",
    closeBtn: "Close",
    escalate: "Escalation record (required before closing)",
    escalateTo: "To",
    reference: "Reference (optional)",
    escalateNote: "What was reported and when (at least ten characters)",
    escalateBtn: "Record escalation",
    escalations: "Escalations",
    flag: "Move to the safeguarding queue",
    flagLead:
      "If the message mentions harm or risk to a child, move it now. This is one way: the ticket becomes urgent, is unassigned and leaves the country queue, so you will no longer see it, and the reason is recorded under your name.",
    flagReason: "Reason (at least ten characters)",
    flagBtn: "Move to safeguarding",
    flagged: "Moved to the safeguarding queue; only safeguarding officers can see it now.",
    erasure: "An erasure request awaits your decision",
    erasureLead:
      "The person who sent this report asked for their data to be erased, and everything else was removed. The report text stays until you decide: keep it while the child still needs it, or remove its text and subject for good once the ticket is closed.",
    erasureReason: "Reason for the decision (at least ten characters)",
    erasureKeep: "Keep the report",
    erasurePurge: "Remove the report text",
    erasureSure: "I understand removing the text is final",
    erasureCloseFirst: "Removal is available once the ticket is closed.",
    officers: "Safeguarding officers",
    officersLead:
      "A safeguarding officer is an admin who reads and follows up safeguarding reports. One admin asks for a change with a written reason, another approves it, and all of it is recorded. Country teams never see these reports.",
    officerFew:
      "One officer is not enough: while they are away, nobody reads the reports. Name a second admin.",
    officerZero: "Nobody reads the reports right now. The first one you name starts at once.",
    officerLast: "The last officer. Name another before removing this one.",
    officerAsks: "Waiting for another admin",
    askGrant: (who: string) => `Name ${who}`,
    askRevoke: (who: string) => `Remove ${who}`,
    askBy: (who: string) => `Asked by ${who}`,
    askMine: "You asked for this, so another admin approves it. You can withdraw it.",
    askAboutMe: "This is about you, so another admin decides it.",
    askReason: "Your reason (at least five characters)",
    askApprove: "Approve",
    askReject: "Reject",
    askWithdraw: "Withdraw",
    asked: "The request was sent and takes effect when another admin approves it.",
    askGrantBtn: "Ask to name them",
    askRevokeBtn: "Ask to remove",
    reportRef: "Report number",
    officerPick: "Admin",
    officerAccount: "Enter your second step from your account",
    officerChoose: "Choose an admin",
    officerNone: "No other admin can be named right now.",
    officerNoFactor: pluralOf({
      one: "{0} admin is not listed because they have not turned on two step verification on their account page.",
      other:
        "{0} admins are not listed because they have not turned on two step verification on their account page.",
    }),
    reason: "Reason",
    officerReason: "Reason (at least five characters)",
    grant: "Name them",
    active: "Active",
    revoked: "Revoked",
    saved: "Saved.",
    dir: { in: "Inbound", out: "Outbound", note: "Note" } as Record<string, string>,
    reasons: {
      answered: "Answered",
      no_response: "No reply from contact",
      spam: "Spam",
      out_of_scope: "Out of scope",
      escalated_external: "Escalated externally",
      duplicate: "Duplicate",
    } as Record<string, string>,
    targets: {
      wamy_safeguarding_lead: "WAMY safeguarding lead",
      country_office_lead: "Country office lead",
      child_services: "Child services",
      police: "Police",
      other: "Other",
    } as Record<EscalationTarget, string>,
    errors: {
      not_found: "Not found.",
      forbidden: "Your role does not allow this action.",
      escalation_required:
        "Record the escalation first; a safeguarding ticket never closes without one.",
      safeguarding_urgent: "A safeguarding ticket is always urgent.",
      safeguarding_not_spam: "A safeguarding ticket cannot be closed as spam.",
      bad_assignee: "This account cannot work on the ticket.",
      bad_merge: "Merge only tickets of the same contact in the same queue.",
      ticket_closed: "The ticket is closed.",
      bad_reason: "Write a reason of at least ten characters.",
      not_self: "You cannot grant the flag to yourself.",
      not_admin: "The flag is for admin accounts only.",
      already_officer: "This admin is already a safeguarding officer.",
      not_officer: "This admin is no longer a safeguarding officer.",
      last_officer:
        "This is the last officer, and reports are never left without a reader. Name another one first.",
      already_asked: "This was already asked for and waits for another admin.",
      same_person: "The admin who asked for the change does not approve it.",
      mfa_required: "This decision needs two factor sign in.",
      no_erasure_request: "This request was already settled.",
      close_first: "Close the ticket first, then remove its text.",
      failed: "The request failed.",
    } as Partial<Record<TicketError, string>>,
  },
});

type T = (typeof COPY)["ar"];
const errText = (t: T, e: TicketError) => t.errors[e] ?? t.errors.failed ?? "";
const selectCls = "min-h-11 rounded-md border border-input bg-background px-3 text-sm";

/** سير التذاكر: عروض، وقائمة مقنّعة، وعرض تذكرة بإجراءاتها، وطابور حماية مقيّد. */
export default function TicketQueue() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const [view, setView] = useState<TicketView>("unassigned");
  const [openId, setOpenId] = useState<string | null>(null);
  const [filters, setFilters] = useState<TicketFilters>(NO_FILTERS);
  const list = useServerFn(listTickets);
  const officer = useServerFn(amSafeguardingOfficer);
  const isOfficer = useQuery({ queryKey: ["cc-sg-officer"], queryFn: () => officer() });
  const views = TICKET_VIEWS.filter(
    (v) => v !== "safeguarding" || (isOfficer.data?.ok && isOfficer.data.data),
  );
  // تنبيه الحماية وباب «اليوم» يحملان `view=safeguarding`: يُفتح الطابور نفسه، لا أوّل عرضٍ قد يكون فارغاً.
  const asked = useRouterState({
    select: (s) => (s.location.search as { view?: unknown }).view === "safeguarding",
  });
  const head = useRef<HTMLHeadingElement>(null);
  const jump = asked && views.includes("safeguarding");
  useEffect(() => {
    if (!jump) return;
    setView("safeguarding");
    head.current?.scrollIntoView({ block: "start" });
    head.current?.focus({ preventScroll: true });
  }, [jump]);
  const key = ["cc-tickets", view];
  const q = useQuery({ queryKey: key, queryFn: () => list({ data: { view } }) });
  const fmt = (s: string) =>
    new Intl.DateTimeFormat(locale === "en" ? "en" : "ar", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(s));
  const loaded = q.data?.ok ? q.data.data : [];
  const shown = filterTickets(loaded, filters);
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  return (
    <section className="space-y-6" data-ticket-queue>
      <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
        <h2 ref={head} tabIndex={-1} className="scroll-mt-24 font-display text-xl font-bold">
          {t.title}
        </h2>
        <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{t.lead}</p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t.title}>
          {views.map((v) => (
            <Button
              key={v}
              size="sm"
              aria-pressed={view === v}
              variant={view === v ? "default" : "outline"}
              className="min-h-11"
              onClick={() => {
                setView(v);
                setOpenId(null);
              }}
            >
              {t.views[v]}
            </Button>
          ))}
        </div>
        <fieldset className="mt-4 flex flex-wrap items-end gap-3" data-ticket-filters>
          <legend className="sr-only">{t.filters}</legend>
          <label className="text-sm">
            {t.country}
            <select
              className={`${selectCls} mt-1 block`}
              value={filters.country}
              onChange={(e) => setFilters({ ...filters, country: e.target.value })}
            >
              <option value="all">{t.all}</option>
              {countriesOf(loaded).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {t.status}
            <select
              className={`${selectCls} mt-1 block`}
              value={filters.status}
              onChange={(e) =>
                setFilters({ ...filters, status: e.target.value as TicketFilters["status"] })
              }
            >
              <option value="all">{t.all}</option>
              {(Object.keys(t.statuses) as TicketStatus[]).map((x) => (
                <option key={x} value={x}>
                  {t.statuses[x]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            {t.priority}
            <select
              className={`${selectCls} mt-1 block`}
              value={filters.priority}
              onChange={(e) =>
                setFilters({ ...filters, priority: e.target.value as TicketFilters["priority"] })
              }
            >
              <option value="all">{t.all}</option>
              {PRIORITIES.map((x) => (
                <option key={x} value={x}>
                  {t.priorities[x]}
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={filters.breachOnly}
              onChange={(e) => setFilters({ ...filters, breachOnly: e.target.checked })}
            />
            {t.breachOnly}
          </label>
          {filtered && (
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11"
              onClick={() => setFilters(NO_FILTERS)}
            >
              {t.clear}
            </Button>
          )}
        </fieldset>
        <p className="mt-1 text-xs text-muted-foreground">{t.filtersNote}</p>
        <div className="mt-4" aria-live="polite">
          {q.isLoading || !q.data ? (
            <PanelState pending={!q.isError} failed={q.isError} onRetry={() => void q.refetch()}>
              {null}
            </PanelState>
          ) : !q.data.ok ? (
            <p role="alert" className="text-sm">
              {errText(t, q.data.error)}
            </p>
          ) : loaded.length === 0 ? (
            <p className="text-sm">{t.none}</p>
          ) : shown.length === 0 ? (
            <p className="text-sm">{t.noMatch}</p>
          ) : (
            <ul className="divide-y divide-border">
              {shown.map((r) => {
                const d = nextDue(r);
                return (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center gap-3 py-3"
                    data-ticket={r.id}
                  >
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {t.priorities[r.priority]}
                    </span>
                    <span className="text-xs">{t.categories[r.category]}</span>
                    <span className="text-xs" dir="ltr">
                      {r.country ?? "—"}
                    </span>
                    <span className="flex-1 text-sm">
                      {r.subject_masked ?? "—"}
                      {r.ref && (
                        <bdi dir="ltr" className="ms-2 tabular-nums text-muted-foreground">
                          {r.ref}
                        </bdi>
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {isClosed(r.status)
                        ? (t.reasons[r.close_reason ?? ""] ?? r.status)
                        : `${d.kind === "first_response" ? t.firstResponse : t.resolution}: ${fmt(d.at)}`}
                    </span>
                    {r.erasure_waiting && (
                      <span className="rounded-full border border-border px-2 py-0.5 text-xs font-bold">
                        {t.erasure}
                      </span>
                    )}
                    {isBreached(r.breach) && (
                      <span className="rounded-full border border-destructive px-2 py-0.5 text-xs text-destructive">
                        {t.breached}
                      </span>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => setOpenId(openId === r.id ? null : r.id)}
                    >
                      {openId === r.id ? t.close : t.open}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      {openId && (
        <TicketView id={openId} t={t} fmt={fmt} listKey={key} onGone={() => setOpenId(null)} />
      )}
      <SavedReplies />
      <TicketOfficers />
    </section>
  );
}

function TicketView({
  id,
  t,
  fmt,
  listKey,
  onGone,
}: {
  id: string;
  t: T;
  fmt: (s: string) => string;
  listKey: unknown[];
  onGone: () => void;
}) {
  const qc = useQueryClient();
  const get = useServerFn(getTicket);
  const fns = {
    assign: useServerFn(assignTicket),
    status: useServerFn(setTicketStatus),
    priority: useServerFn(setTicketPriority),
    note: useServerFn(addTicketNote),
    merge: useServerFn(mergeTicket),
    close: useServerFn(closeTicket),
    escalate: useServerFn(escalateSafeguarding),
    flag: useServerFn(flagSafeguarding),
    erasure: useServerFn(settleErasure),
  };
  const key = ["cc-ticket", id];
  const q = useQuery({ queryKey: key, queryFn: () => get({ data: { id } }) });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState<CloseReason>("answered");
  const [to, setTo] = useState<EscalationTarget>("wamy_safeguarding_lead");
  const [ref, setRef] = useState("");
  const [escNote, setEscNote] = useState("");
  const [flagWhy, setFlagWhy] = useState("");

  const flag = async () => {
    setBusy(true);
    try {
      const r = await fns.flag({ data: { id, reason: flagWhy } });
      if (!r.ok) return void toast.error(errText(t, r.error));
      toast.success(t.flagged);
      setFlagWhy("");
      await qc.invalidateQueries({ queryKey: listKey });
      onGone();
    } catch {
      toast.error(t.errors.failed ?? "");
    } finally {
      setBusy(false);
    }
  };

  const act = async (fn: () => Promise<{ ok: true } | { ok: false; error: TicketError }>) => {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) return void toast.error(errText(t, r.error));
      toast.success(t.saved);
      await qc.invalidateQueries({ queryKey: key });
      await qc.invalidateQueries({ queryKey: listKey });
    } catch {
      toast.error(t.errors.failed ?? "");
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading || !q.data)
    return (
      <PanelState pending={!q.isError} failed={q.isError} onRetry={() => void q.refetch()}>
        {null}
      </PanelState>
    );
  if (!q.data.ok)
    return (
      <p role="alert" className="text-sm">
        {errText(t, q.data.error)}
      </p>
    );
  const d = q.data.data;
  const sg = d.category === "safeguarding";
  const closed = isClosed(d.status) || d.merged_into !== null;

  return (
    <div
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      data-ticket-view={d.id}
    >
      <h3 className="font-bold">{d.subject ?? "—"}</h3>
      {d.ref && (
        <p className="text-small text-muted-foreground">
          {t.reportRef}{" "}
          <bdi dir="ltr" className="tabular-nums">
            {d.ref}
          </bdi>
        </p>
      )}
      <p className="mt-1 text-xs text-muted-foreground" dir="ltr">
        {d.id}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {t.firstResponse}: {fmt(d.first_response_due)} · {t.resolution}: {fmt(d.resolve_due)}
        {isBreached(d.breach) && ` · ${t.breached}`}
      </p>
      {d.body_withheld && <p className="mt-2 text-sm">{t.withheld}</p>}
      <h4 className="mt-4 font-bold">{t.thread}</h4>
      <ol className="mt-2 space-y-3" aria-label={t.thread}>
        {d.messages.map((m) => (
          <li
            key={m.id}
            data-direction={m.direction}
            className={`rounded-xl p-3 text-sm ${
              m.direction === "in"
                ? "me-8 bg-muted/50"
                : m.direction === "out"
                  ? "ms-8 border border-border"
                  : "border border-dashed border-border bg-secondary/40"
            }`}
          >
            <p className="text-xs text-muted-foreground">
              {t.dir[m.direction]}
              {m.mine && ` · ${t.you}`} · <time dateTime={m.at}>{fmt(m.at)}</time>
              {m.direction === "in" && ` · ${m.sender_verified ? t.verified : t.unverified}`}
              {m.attachments > 0 && ` · ${m.attachments} ${t.attachments}`}
              {m.from_merged && ` · ${t.merged}`}
            </p>
            {m.body !== null && <p className="mt-1 whitespace-pre-wrap leading-6">{m.body}</p>}
          </li>
        ))}
      </ol>

      {sg && d.escalations && d.escalations.length > 0 && (
        <div className="mt-4">
          <h4 className="font-bold">{t.escalations}</h4>
          <ul className="mt-2 space-y-2 text-sm">
            {d.escalations.map((x, i) => (
              <li key={i}>
                {t.targets[x.to]} · {fmt(x.at)}
                {x.reference ? ` · ${x.reference}` : ""}: {x.note}
              </li>
            ))}
          </ul>
        </div>
      )}

      {d.erasure_waiting && (
        <ErasureDecision
          t={t}
          busy={busy}
          closed={d.status === "resolved"}
          onDecide={(purge, reason) => void act(() => fns.erasure({ data: { id, purge, reason } }))}
        />
      )}

      {canFlagSafeguarding(d) && (
        <fieldset
          className="mt-6 space-y-2 rounded-xl border border-border p-3"
          data-flag-safeguarding
        >
          <legend className="px-1 text-sm font-bold">{t.flag}</legend>
          <p className="text-sm text-muted-foreground">{t.flagLead}</p>
          <label className="block text-sm">
            {t.flagReason}
            <Textarea
              className="mt-1"
              value={flagWhy}
              maxLength={FLAG_REASON_MAX}
              onChange={(e) => setFlagWhy(e.target.value)}
            />
          </label>
          <Button
            size="sm"
            variant="destructive"
            className="min-h-11"
            disabled={busy || !flagReasonOk(flagWhy)}
            onClick={() => void flag()}
          >
            {t.flagBtn}
          </Button>
        </fieldset>
      )}

      {d.can_act && !closed && (
        <div className="mt-6">
          <TicketReply
            id={id}
            onSent={async () => {
              await qc.invalidateQueries({ queryKey: key });
            }}
          />
        </div>
      )}

      {d.can_act && !closed && (
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Button
              size="sm"
              className="min-h-11"
              disabled={busy}
              onClick={() =>
                void act(() =>
                  fns.assign({ data: { id, assignee: d.assigned_to_me ? null : "me" } }),
                )
              }
            >
              {d.assigned_to_me ? t.unassign : t.assignMe}
            </Button>
            <label className="block text-sm">
              {t.status}
              <select
                className={`${selectCls} mt-1 w-full`}
                value={d.status}
                disabled={busy}
                onChange={(e) =>
                  void act(() =>
                    fns.status({
                      data: { id, status: e.target.value as (typeof SETTABLE_STATUSES)[number] },
                    }),
                  )
                }
              >
                {SETTABLE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t.statuses[s]}
                  </option>
                ))}
              </select>
            </label>
            {!sg && (
              <label className="block text-sm">
                {t.priority}
                <select
                  className={`${selectCls} mt-1 w-full`}
                  value={d.priority}
                  disabled={busy}
                  onChange={(e) =>
                    void act(() =>
                      fns.priority({
                        data: { id, priority: e.target.value as (typeof PRIORITIES)[number] },
                      }),
                    )
                  }
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {t.priorities[p]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="block text-sm">
              {t.mergeInto}
              <Input
                dir="ltr"
                className="mt-1"
                value={target}
                onChange={(e) => setTarget(e.target.value.trim())}
              />
            </label>
            <Button
              size="sm"
              variant="outline"
              className="min-h-11"
              disabled={busy || !/^[0-9a-f-]{36}$/i.test(target)}
              onClick={() => void act(() => fns.merge({ data: { source: id, target } }))}
            >
              {t.merge}
            </Button>
          </div>

          <div className="space-y-2">
            <label className="block text-sm">
              {t.note}
              <Textarea
                className="mt-1"
                value={note}
                maxLength={2000}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <Button
              size="sm"
              className="min-h-11"
              disabled={busy || !note.trim()}
              onClick={() =>
                void act(async () => {
                  const r = await fns.note({ data: { id, body: note } });
                  if (r.ok) setNote("");
                  return r;
                })
              }
            >
              {t.addNote}
            </Button>

            {sg && (
              <fieldset className="space-y-2 rounded-xl border border-border p-3">
                <legend className="px-1 text-sm font-bold">{t.escalate}</legend>
                <label className="block text-sm">
                  {t.escalateTo}
                  <select
                    className={`${selectCls} mt-1 w-full`}
                    value={to}
                    onChange={(e) => setTo(e.target.value as EscalationTarget)}
                  >
                    {ESCALATION_TARGETS.map((x) => (
                      <option key={x} value={x}>
                        {t.targets[x]}
                      </option>
                    ))}
                  </select>
                </label>
                <Input
                  value={ref}
                  maxLength={200}
                  aria-label={t.reference}
                  placeholder={t.reference}
                  onChange={(e) => setRef(e.target.value)}
                />
                <Textarea
                  value={escNote}
                  maxLength={2000}
                  aria-label={t.escalateNote}
                  placeholder={t.escalateNote}
                  onChange={(e) => setEscNote(e.target.value)}
                />
                <Button
                  size="sm"
                  className="min-h-11"
                  disabled={busy || escNote.trim().length < 10}
                  onClick={() =>
                    void act(async () => {
                      const r = await fns.escalate({
                        data: { id, to, note: escNote, ...(ref.trim() ? { reference: ref } : {}) },
                      });
                      if (r.ok) setEscNote("");
                      return r;
                    })
                  }
                >
                  {t.escalateBtn}
                </Button>
              </fieldset>
            )}

            <label className="block text-sm">
              {t.closeWith}
              <select
                className={`${selectCls} mt-1 w-full`}
                value={reason}
                onChange={(e) => setReason(e.target.value as CloseReason)}
              >
                {CLOSE_REASONS.filter((r) => !(sg && r === "spam")).map((r) => (
                  <option key={r} value={r}>
                    {t.reasons[r]}
                  </option>
                ))}
              </select>
            </label>
            <Button
              size="sm"
              variant="outline"
              className="min-h-11"
              disabled={busy || (sg && d.escalated_at === null)}
              onClick={() => void act(() => fns.close({ data: { id, reason } }))}
            >
              {t.closeBtn}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** قرار مسؤول الحماية في طلب محو: يُبقي البلاغ، أو يمحو نصّه بعد إغلاقه. وكلاهما بسبب. */
function ErasureDecision({
  t,
  busy,
  closed,
  onDecide,
}: {
  t: T;
  busy: boolean;
  closed: boolean;
  onDecide: (purge: boolean, reason: string) => void;
}) {
  const [why, setWhy] = useState("");
  const [sure, setSure] = useState(false);
  const ready = !busy && flagReasonOk(why);
  return (
    <fieldset className="mt-6 space-y-3 rounded-xl border border-border p-4" data-erasure-decision>
      <legend className="px-1 text-sm font-bold">{t.erasure}</legend>
      <p className="max-w-prose text-sm leading-6 text-muted-foreground">{t.erasureLead}</p>
      <label className="block text-sm">
        {t.erasureReason}
        <Textarea
          className="mt-1"
          value={why}
          maxLength={FLAG_REASON_MAX}
          onChange={(e) => setWhy(e.target.value)}
        />
      </label>
      {closed ? (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          {t.erasureSure}
        </label>
      ) : (
        <p className="text-sm">{t.erasureCloseFirst}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          className="min-h-11"
          disabled={!ready}
          onClick={() => onDecide(false, why)}
        >
          {t.erasureKeep}
        </Button>
        <Button
          size="sm"
          variant="destructive"
          className="min-h-11"
          disabled={!ready || !closed || !sure}
          onClick={() => onDecide(true, why)}
        >
          {t.erasurePurge}
        </Button>
      </div>
    </fieldset>
  );
}

/** طلبُ تغييرٍ واحد: من ومن طلب ولماذا، ثم قرارُ مديرٍ ثالث، أو سحبُ الطالب طلبَه. */
function OfficerAsk({
  ask,
  t,
  busy,
  onDecide,
}: {
  ask: OfficerRequest;
  t: T;
  busy: boolean;
  onDecide: (approve: boolean, why: string) => Promise<void>;
}) {
  const [why, setWhy] = useState("");
  const ready = !busy && why.trim().length >= 5;
  return (
    <li className="space-y-2 rounded-2xl border border-border p-4 text-small leading-7">
      <p className="font-semibold">
        {(ask.wants ? t.askGrant : t.askRevoke)(isolate(ask.subject))}
      </p>
      <p className="text-muted-foreground">
        {t.askBy(isolate(ask.by))} · {isolate(ask.reason)}
      </p>
      {ask.about_me ? (
        <p>{t.askAboutMe}</p>
      ) : (
        <>
          {ask.mine && <p>{t.askMine}</p>}
          <label className="block font-semibold">
            {t.askReason}
            <Input
              className="mt-1"
              value={why}
              maxLength={500}
              autoComplete="off"
              onChange={(e) => setWhy(e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {!ask.mine && (
              <Button
                className="min-h-11"
                disabled={!ready}
                onClick={() => void onDecide(true, why)}
              >
                {t.askApprove}
              </Button>
            )}
            <Button
              variant="outline"
              className="min-h-11"
              disabled={!ready}
              onClick={() => void onDecide(false, why)}
            >
              {ask.mine ? t.askWithdraw : t.askReject}
            </Button>
          </div>
        </>
      )}
    </li>
  );
}

/** من يقرأ بلاغات الحماية: يُختار باسمه من مديرين يصلحون، ولا يُطلب معرّف حساب. */
export function TicketOfficers() {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const list = useServerFn(listSafeguardingOfficers);
  const set = useServerFn(setSafeguardingOfficer);
  const decide = useServerFn(decideSafeguardingOfficer);
  const candidates = useServerFn(listOfficerCandidates);
  const q = useQuery({ queryKey: ["cc-sg-officers"], queryFn: () => list() });
  const able = useQuery({
    queryKey: ["cc-sg-officers", "candidates"],
    queryFn: () => candidates(),
    enabled: q.data?.ok === true,
  });
  const [user, setUser] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  // جلسةٌ بخطوةٍ واحدة: يقول السطر ما يلزم ويقود إليه، ولا يُترك التكليف لنافذةٍ تختفي.
  const [weak, setWeak] = useState(false);
  // غير المدير يتلقى forbidden: لا لوحة له.
  if (!q.data?.ok) return null;

  const act = async (send: () => Promise<{ ok: boolean; error?: TicketError; data?: unknown }>) => {
    setBusy(true);
    try {
      const r = await send();
      if (!r.ok && r.error === "mfa_required") return setWeak(true);
      if (!r.ok) toast.error(errText(t, r.error ?? "failed"));
      else {
        toast.success(r.data === "asked" ? t.asked : t.saved);
        setReason("");
        setUser("");
      }
      await qc.invalidateQueries({ queryKey: ["cc-sg-officers"] });
    } catch {
      toast.error(t.errors.failed ?? "");
    } finally {
      setBusy(false);
    }
  };
  const run = (target: string, grant: boolean) =>
    act(() => set({ data: { user: target, grant, reason } }));

  const names = able.data?.ok ? able.data.data.names : {};
  const people = able.data?.ok ? able.data.data.people : [];
  const missing = able.data?.ok ? able.data.data.no_factor : 0;
  const asks = (able.data?.ok ? able.data.data.requests : null) ?? [];
  const active = (able.data?.ok ? able.data.data.active : null) ?? null;
  const refused = able.data && !able.data.ok ? able.data.error : weak ? "mfa_required" : null;
  return (
    <div className="rounded-3xl border border-border bg-card p-6 shadow-soft" data-sg-officers>
      <h3 className="font-bold">{t.officers}</h3>
      <p className="mt-1 max-w-prose text-small leading-7 text-muted-foreground">
        {t.officersLead}
      </p>
      {active !== null && active < 2 && (
        <p className="mt-2 text-small font-semibold leading-7" data-sg-few>
          {active === 0 ? t.officerZero : t.officerFew}
        </p>
      )}
      <ul className="mt-3 divide-y divide-border text-small">
        {q.data.data.map((o) => (
          <li key={o.user_id} className="flex flex-wrap items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              {names[o.user_id] && (
                <b className="font-semibold">
                  <Name>{names[o.user_id]}</Name>{" "}
                </b>
              )}
              {o.email_masked && (
                <bdi dir="ltr" className="text-muted-foreground">
                  {o.email_masked}
                </bdi>
              )}
            </span>
            <span className="text-caption">{o.active ? t.active : t.revoked}</span>
            {o.active && !o.me && active === 1 && (
              <span className="text-caption text-muted-foreground">{t.officerLast}</span>
            )}
            {o.active && !o.me && active !== null && active > 1 && (
              <Button
                variant="outline"
                className="min-h-11"
                disabled={busy || reason.trim().length < 5}
                onClick={() => void run(o.user_id, false)}
              >
                {t.askRevokeBtn}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {asks.length > 0 && (
        <section className="mt-4" aria-labelledby="sg-asks" data-sg-asks>
          <h4 id="sg-asks" className="text-small font-bold">
            {t.officerAsks}
          </h4>
          <ul className="mt-2 space-y-3">
            {asks.map((a) => (
              <OfficerAsk
                key={a.id}
                ask={a}
                t={t}
                busy={busy}
                onDecide={(approve, why) =>
                  act(() => decide({ data: { id: a.id, approve, reason: why } }))
                }
              />
            ))}
          </ul>
        </section>
      )}
      {refused ? (
        <div role="alert" className="mt-3 text-small leading-7">
          <p>{errText(t, refused)}</p>
          {refused === "mfa_required" && (
            <Button asChild variant="outline" className="mt-2 h-auto min-h-11 whitespace-normal">
              <Link to="/account">{t.officerAccount}</Link>
            </Button>
          )}
        </div>
      ) : able.data && people.length === 0 ? (
        <p className="mt-3 text-small font-semibold">{t.officerNone}</p>
      ) : (
        <form
          className="mt-3 grid items-end gap-3 text-small sm:grid-cols-[2fr_2fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            void run(user, true);
          }}
        >
          <label className="block font-semibold">
            {t.officerPick}
            <select
              className={`${selectCls} mt-1 w-full`}
              value={user}
              disabled={busy || !able.data}
              onChange={(e) => setUser(e.target.value)}
            >
              <option value="">{t.officerChoose}</option>
              {people.map((p) => (
                <option key={p.user_id} value={p.user_id}>
                  {p.name ? `${isolate(p.name)} (${p.email_masked})` : p.email_masked}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-semibold">
            {t.officerReason}
            <Input
              className="mt-1"
              value={reason}
              maxLength={500}
              autoComplete="off"
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button
            type="submit"
            className="min-h-11"
            disabled={busy || !user || reason.trim().length < 5}
          >
            {active === 0 ? t.grant : t.askGrantBtn}
          </Button>
        </form>
      )}
      {missing > 0 && (
        <p className="mt-3 text-small leading-7 text-muted-foreground">
          {t.officerNoFactor(missing)}
        </p>
      )}
    </div>
  );
}
