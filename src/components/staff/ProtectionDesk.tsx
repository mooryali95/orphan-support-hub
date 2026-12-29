import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Clock, EyeOff, Link2, Lock, LockOpen, ShieldAlert } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { useSend, type Refused } from "@/components/admin/transfers/use-transfer";
import { DashboardShell } from "@/components/DashboardShell";
import type { BandFigure } from "@/components/kit/RoleBand";
import { DESK_CARD, DutyNote, DutyRead, NoteForm } from "@/components/staff/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PanelEmpty } from "@/components/ui/panel-state";
import { StateChip, type ChipTone } from "@/components/ui/state-chip";
import { countryName } from "@/lib/countries";
import { isolate } from "@/lib/format";
import { jumpTo } from "@/lib/jump-to";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import { refocus } from "@/lib/refocus";
import {
  CLOSE_REASONS,
  ESCALATION_TARGETS,
  type CloseReason,
  type EscalationTarget,
  type ProtectionBoard,
  type ReportDetail,
  type ReportRow,
  type ReportStage,
  type ReportStep,
} from "@/lib/staff-duties";
import {
  getProtectionBoard,
  getProtectionLog,
  openProtectionReport,
  stepProtectionReport,
} from "@/lib/staff-duties.functions";
import { cn } from "@/lib/utils";

export const PROTECTION_COPY = defineCopy("components/staff/ProtectionDesk", {
  ar: {
    role: "مسؤول الحماية",
    title: "بلاغات حماية الطفل",
    lead: "تقرأ البلاغات وتتابعها حتى تُغلق، وتجمّد ملفّ الطفل حين يلزم. ولا يظهر هنا مالٌ ولا بيانات كافلٍ ولا ملفّ طفلٍ لا يخصّه بلاغ.",
    fNew: "بلاغات تنتظر أوّل ردّ",
    fLate: "تجاوزت موعد الردّ",
    fOpen: "بلاغات قيد المتابعة",
    fFrozen: "ملفّات مجمّدة",
    queue: "البلاغات",
    queueLead: "المتأخّر أوّلاً. افتح البلاغ لتقرأ نصّه، وكلّ فتحٍ يُكتب في سجلّ الحماية.",
    allDone: "لا بلاغ ينتظر أوّل ردّ.",
    none: "لا بلاغات الآن",
    noneText: "حين يصل بلاغٌ من صفحة حماية الطفل يظهر هنا، وتجد إشعاراً به في حسابك.",
    unlinked: "لم يُربط بملفّ طفل",
    file: (f: string) => `ملفّ ${f}`,
    late: "متأخّر",
    stage: {
      new: "جديد",
      following: "قيد المتابعة",
      escalated: "صُعِّد",
      closed: "مغلق",
    } as Record<ReportStage, string>,
    open: "افتح البلاغ",
    hide: "أغلق العرض",
    named: (v: string, r: string) => `${v}: ${r}`,
    direction: { in: "وصل", out: "أُرسل", note: "ملاحظة داخلية" } as Record<string, string>,
    purged: "حُذف هذا النصّ بعد انتهاء مدّة حفظه.",
    noText: "لا نصّ في هذا البلاغ.",
    child: "بيانات الطفل الأساسية",
    age: pluralOf(
      {
        one: "سنة واحدة",
        two: "سنتان",
        few: "{0} سنوات",
        many: "{0} سنة",
        other: "{0} سنة",
      },
      0,
      "ar",
    ),
    link: "اربط البلاغ بملفّ الطفل",
    linkLead: "اكتب رقم الملفّ كما جاء في البلاغ، فتظهر بيانات الطفل الأساسية وزرّ التجميد.",
    linkField: "رقم ملفّ الطفل",
    linkSend: "اربط",
    linked: "رُبط البلاغ بالملفّ",
    follow: "ابدأ المتابعة",
    followed: "بدأت متابعة البلاغ",
    escalate: "صعّد البلاغ",
    escalateAgain: "صعّده لجهةٍ أخرى",
    escalated: "سُجّل التصعيد",
    close: "أغلق البلاغ",
    closed: "أُغلق البلاغ",
    closeRule: "لا يُغلق البلاغ قبل تسجيل التصعيد.",
    closeWhy: "بمَ انتهى البلاغ؟",
    closeReasons: {
      escalated_external: "تولّته الجهة المختصّة",
      answered: "عولج وأُجيب المُبلِّغ",
      no_response: "لم يردّ المُبلِّغ",
      out_of_scope: "ليس بلاغ حماية",
    } as Record<CloseReason, string>,
    confirmClose: "أكّد الإغلاق",
    cancel: "إلغاء",
    freeze: "جمّد ملفّ الطفل",
    froze: "جُمّد الملفّ",
    unfreeze: "ارفع التجميد",
    unfroze: "رُفع التجميد",
    frozen: "الملفّ مجمّد",
    to: "إلى من؟",
    targets: {
      wamy_safeguarding_lead: "مسؤول الحماية في الندوة",
      country_office_lead: "مدير مكتب الدولة",
      child_services: "خدمات رعاية الطفل الرسمية",
      police: "الشرطة",
      other: "جهة أخرى",
    } as Record<EscalationTarget, string>,
    reference: "رقم البلاغ عندهم (إن وُجد)",
    escalateNote: "ما الذي أُبلغ ومتى؟",
    freezeNote: "سبب التجميد",
    unfreezeNote: "سبب رفع التجميد",
    noteHint: "تُحفظ في سجلّ الحماية وحده.",
    confirmEscalate: "سجّل التصعيد",
    confirmFreeze: "أكّد التجميد",
    confirmUnfreeze: "أكّد رفع التجميد",
    escalations: "التصعيد",
    frozenTitle: "الملفّات المجمّدة",
    frozenLead:
      "الطفل لا يظهر في الدليل، ولا تبدأ له كفالة جديدة. ولا يُقال السبب لأحدٍ خارج الحماية.",
    frozenNone: "لا ملفّ مجمّد الآن.",
    log: "خطواتك في سجلّ الحماية",
    logNone: "كلّ خطوةٍ تتّخذها تُسجَّل هنا باسمك ووقتها.",
    steps: {
      view: "فُتح البلاغ",
      link: "رُبط بملفّ طفل",
      follow: "بدأت المتابعة",
      escalate: "صُعِّد",
      close: "أُغلق",
      freeze: "جُمّد الملفّ",
      unfreeze: "رُفع التجميد",
    } as Record<string, string>,
  },
  en: {
    role: "Safeguarding officer",
    title: "Safeguarding reports",
    lead: "You read reports and follow them until they are closed, and freeze a child's file when needed. No money, no sponsor's details and no file without a report appear here.",
    fNew: "Awaiting a first response",
    fLate: "Past the response time",
    fOpen: "Being followed up",
    fFrozen: "Frozen files",
    queue: "Reports",
    queueLead:
      "Overdue first. Open a report to read its text. Every opening is kept in the safeguarding log.",
    allDone: "No report is waiting for a first response.",
    none: "No reports now",
    noneText:
      "When a report arrives from the safeguarding page it shows here, with a notification in your account.",
    unlinked: "Not linked to a child's file",
    file: (f: string) => `File ${f}`,
    late: "Overdue",
    stage: {
      new: "New",
      following: "Being followed up",
      escalated: "Escalated",
      closed: "Closed",
    } as Record<ReportStage, string>,
    open: "Open report",
    hide: "Close view",
    named: (v: string, r: string) => `${v}: ${r}`,
    direction: { in: "Received", out: "Sent", note: "Internal note" } as Record<string, string>,
    purged: "This text was removed after its retention period.",
    noText: "This report has no text.",
    child: "The child's basic details",
    age: pluralOf({ one: "{0} year old", other: "{0} years old" }),
    link: "Link the report to the child's file",
    linkLead:
      "Write the file number as the report gives it. The child's basic details and the freeze button then appear.",
    linkField: "Child's file number",
    linkSend: "Link",
    linked: "The report is linked to the file",
    follow: "Start follow-up",
    followed: "Follow-up started",
    escalate: "Escalate",
    escalateAgain: "Escalate to someone else",
    escalated: "Escalation recorded",
    close: "Close report",
    closed: "Report closed",
    closeRule: "A report never closes before an escalation is recorded.",
    closeWhy: "How did it end?",
    closeReasons: {
      escalated_external: "The responsible authority took it over",
      answered: "Handled, and the reporter was answered",
      no_response: "The reporter did not reply",
      out_of_scope: "Not a safeguarding matter",
    } as Record<CloseReason, string>,
    confirmClose: "Confirm closing",
    cancel: "Cancel",
    freeze: "Freeze the child's file",
    froze: "File frozen",
    unfreeze: "Lift the freeze",
    unfroze: "Freeze lifted",
    frozen: "File frozen",
    to: "To whom?",
    targets: {
      wamy_safeguarding_lead: "WAMY safeguarding lead",
      country_office_lead: "Country office lead",
      child_services: "Child services",
      police: "Police",
      other: "Someone else",
    } as Record<EscalationTarget, string>,
    reference: "Their reference number (if any)",
    escalateNote: "What was reported, and when?",
    freezeNote: "Reason for the freeze",
    unfreezeNote: "Reason for lifting the freeze",
    noteHint: "Kept in the safeguarding log only.",
    confirmEscalate: "Record the escalation",
    confirmFreeze: "Confirm the freeze",
    confirmUnfreeze: "Confirm lifting it",
    escalations: "Escalations",
    frozenTitle: "Frozen files",
    frozenLead:
      "The child leaves the directory and no new sponsorship starts. Nobody outside safeguarding is told why.",
    frozenNone: "No file is frozen now.",
    log: "Your steps in the safeguarding log",
    logNone: "Every step you take is recorded here with your name and the time.",
    steps: {
      view: "Report opened",
      link: "Linked to a child's file",
      follow: "Follow-up started",
      escalate: "Escalated",
      close: "Closed",
      freeze: "File frozen",
      unfreeze: "Freeze lifted",
    } as Record<string, string>,
  },
});

const STAGE_TONE: Record<ReportStage, ChipTone> = {
  new: "warning",
  following: "info",
  escalated: "info",
  closed: "success",
};
const KEY = ["protection"] as const;

function useWhen() {
  const locale = useLocale();
  return (iso: string) =>
    new Date(iso).toLocaleString(locale, {
      numberingSystem: "latn",
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Riyadh",
    });
}

/**
 * مكتب مسؤول الحماية: الطابور بالمتأخّر أوّلاً، ونصّ البلاغ لا يُقرأ إلا بفتحه، وبيانات الطفل تأتي مع بلاغه
 * وحده بعد ربطه برقم ملفّه. لا قائمة أطفالٍ هنا ولا بحثٌ بالاسم ولا رقم مال.
 */
export function ProtectionDesk() {
  const t = useCopy(PROTECTION_COPY);
  const fetchBoard = useServerFn(getProtectionBoard);
  const board = useQuery({ queryKey: [...KEY, "board"], queryFn: () => fetchBoard() });
  const seen = board.data?.ok ? board.data.data : null;
  const count = (f: (r: ReportRow) => boolean) =>
    seen ? String(seen.reports.filter(f).length) : null;
  const toQueue = () => jumpTo("protection-queue");
  const base = { waiting: board.isPending, onClick: toQueue };
  const late = count((r) => r.late === true);
  const figures: BandFigure[] = [
    { ...base, label: t.fNew, value: count((r) => r.stage === "new"), dot: "bg-gold" },
    { ...base, label: t.fLate, value: late, dot: Number(late) ? "bg-destructive" : undefined },
    {
      ...base,
      label: t.fOpen,
      value: count((r) => r.stage === "following" || r.stage === "escalated"),
      dot: "bg-gold-soft",
    },
    {
      ...base,
      label: t.fFrozen,
      value: seen ? String(seen.frozen.length) : null,
      onClick: () => jumpTo("protection-frozen"),
    },
  ];
  return (
    <DashboardShell
      title={t.title}
      description={t.lead}
      band={{ role: t.role, icon: <ShieldAlert />, figures: seen || !board.data ? figures : [] }}
    >
      <DutyRead
        data={board.data}
        failed={board.isError}
        onRetry={() => void board.refetch()}
        children={(b) => <Board board={b} />}
      />
    </DashboardShell>
  );
}

function Board({ board }: { board: ProtectionBoard }) {
  const t = useCopy(PROTECTION_COPY);
  const when = useWhen();
  const [open, setOpen] = useState<string | null>(null);
  const next = board.reports.find((r) => r.stage === "new")?.id;
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section aria-labelledby="protection-queue">
        <h2 id="protection-queue" className="scroll-mt-32 text-lg font-bold">
          {t.queue}
        </h2>
        {board.reports.length === 0 ? (
          <div className="mt-4">
            <PanelEmpty title={t.none} text={t.noneText} />
          </div>
        ) : (
          <>
            <p className="mt-1 text-sm leading-7 text-muted-foreground">
              {next ? t.queueLead : t.allDone}
            </p>
            <ul className="mt-4 grid gap-3">
              {board.reports.map((r, i) => {
                const isOpen = open === r.id;
                return (
                  <li
                    key={r.id}
                    id={`report-${r.id}`}
                    data-report-stage={r.stage}
                    style={{ animationDelay: `${Math.min(i, 5) * 110 + 240}ms` }}
                    className={cn(
                      "reveal rounded-2xl border border-border bg-card p-4 shadow-soft focus-visible:outline-2 focus-visible:outline-ring",
                      r.id === next && "border-s-4 border-s-primary",
                      r.stage === "closed" && "bg-secondary/40 shadow-none",
                    )}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <bdi dir="ltr" className="font-mono text-sm font-bold">
                            {r.ref}
                          </bdi>
                          <StateChip tone={STAGE_TONE[r.stage]}>{t.stage[r.stage]}</StateChip>
                          {r.late && <StateChip tone="danger">{t.late}</StateChip>}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm leading-7 text-muted-foreground">
                          <span>{r.file ? t.file(isolate(r.file)) : t.unlinked}</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="size-3.5" aria-hidden="true" />
                            {when(r.at)}
                          </span>
                        </p>
                      </div>
                      <Button
                        variant={r.id === next && !isOpen ? "default" : "outline"}
                        className="min-h-11 w-full sm:w-auto sm:shrink-0"
                        aria-expanded={isOpen}
                        aria-label={t.named(isOpen ? t.hide : t.open, r.ref)}
                        onClick={() => setOpen(isOpen ? null : r.id)}
                      >
                        {isOpen ? t.hide : t.open}
                      </Button>
                    </div>
                    {isOpen && <Report id={r.id} />}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
      <div className="grid gap-6">
        <Frozen rows={board.frozen} />
        <Log />
      </div>
    </div>
  );
}

/** خطوةٌ على بلاغ: تُرسل مرّةً، ويُقال ما تمّ، ثم يُقرأ الطابور والبلاغ والسجلّ من جديد. */
function useStep(id: string, row = `report-${id}`) {
  const send = useServerFn(stepProtectionReport);
  const qc = useQueryClient();
  const s = useSend();
  const step = async (data: ReportStep, said: string) => {
    const done = await s.send(() => send({ data }));
    if (!done) return false;
    toast.success(said);
    await qc.invalidateQueries({ queryKey: KEY });
    refocus(row);
    return true;
  };
  return { ...s, step };
}

function Report({ id }: { id: string }) {
  const fetchReport = useServerFn(openProtectionReport);
  // نصّ البلاغ لا يبقى في ذاكرة المتصفّح بعد إغلاقه، ولا يُعاد فتحه (وكتابته في السجلّ) بمجرّد العودة إلى النافذة.
  const q = useQuery({
    queryKey: [...KEY, "report", id],
    queryFn: () => fetchReport({ data: { id } }),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return (
    <div className="mt-4 border-t border-border pt-4">
      <DutyRead
        data={q.data}
        failed={q.isError}
        onRetry={() => void q.refetch()}
        children={(r) => <ReportBody r={r} />}
      />
    </div>
  );
}

function ReportBody({ r }: { r: ReportDetail }) {
  const t = useCopy(PROTECTION_COPY);
  const locale = useLocale();
  const when = useWhen();
  const { busy, refused, setRefused, step } = useStep(r.id);
  const [form, setForm] = useState<"escalate" | "freeze" | "unfreeze" | "close" | null>(null);
  const [to, setTo] = useState<EscalationTarget>("wamy_safeguarding_lead");
  const [reference, setReference] = useState("");
  const [why, setWhy] = useState<CloseReason>("escalated_external");
  const refId = useId();
  const show = (f: typeof form) => {
    setRefused(null);
    setForm(f);
  };
  const act = async (data: ReportStep, said: string) => {
    if (await step(data, said)) show(null);
  };
  const live = r.stage !== "closed";
  const child = r.child;

  return (
    <div className="space-y-4 text-sm">
      {r.messages.length === 0 && <p className="text-muted-foreground">{t.noText}</p>}
      {r.messages.map((m, i) => (
        <div key={m.at + i}>
          <p className="text-xs text-muted-foreground tabular-nums">
            {t.direction[m.direction]} · {when(m.at)}
          </p>
          <p
            dir="auto"
            className={cn(
              "mt-1 text-base leading-8 text-pretty break-words whitespace-pre-line",
              !m.body && "text-muted-foreground",
            )}
          >
            {m.body ?? t.purged}
          </p>
        </div>
      ))}

      {r.escalations.length > 0 && (
        <div>
          <p className="font-bold">{t.escalations}</p>
          <ul className="mt-1 space-y-2">
            {r.escalations.map((e) => (
              <li key={e.at + e.to} className="border-s-2 border-primary/30 ps-3 leading-7">
                <span className="font-bold">{t.targets[e.to]}</span>
                {e.reference && (
                  <>
                    {" "}
                    · <bdi dir="ltr">{e.reference}</bdi>
                  </>
                )}
                <span className="block break-words">{e.note}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {when(e.at)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {child ? (
        <div className="rounded-xl bg-secondary/60 px-3 py-2 leading-7" data-report-child>
          <p className="text-xs font-bold text-muted-foreground">{t.child}</p>
          <p className="flex flex-wrap items-center gap-x-2">
            <span className="font-bold">
              <bdi>{child.name}</bdi>
            </span>
            {child.age !== null && <span>· {t.age(child.age)}</span>}
            {child.country && <span>· {countryName(child.country, locale)}</span>}
            <span>· {t.file(isolate(child.file))}</span>
            {child.frozen && <StateChip tone="warning">{t.frozen}</StateChip>}
          </p>
        </div>
      ) : (
        live && (
          <LinkChild
            busy={busy}
            onLink={(code) => act({ step: "link", id: r.id, code }, t.linked)}
          />
        )
      )}

      {form === "close" ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void act({ step: "close", id: r.id, reason: why }, t.closed);
          }}
        >
          <Pick
            legend={t.closeWhy}
            all={CLOSE_REASONS}
            names={t.closeReasons}
            at={why}
            onPick={setWhy}
          />
          <DutyNote refused={refused} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11" disabled={busy}>
              {t.confirmClose}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => show(null)}>
              {t.cancel}
            </Button>
          </div>
        </form>
      ) : form === "escalate" ? (
        <NoteForm
          key="escalate"
          label={t.escalateNote}
          hint={t.noteHint}
          submit={t.confirmEscalate}
          busy={busy}
          refused={refused}
          onCancel={() => show(null)}
          onSend={(note) =>
            void act({ step: "escalate", id: r.id, to, reference, note }, t.escalated)
          }
        >
          <Pick legend={t.to} all={ESCALATION_TARGETS} names={t.targets} at={to} onPick={setTo} />
          <div>
            <label htmlFor={refId} className="font-bold">
              {t.reference}
            </label>
            <Input
              id={refId}
              dir="ltr"
              maxLength={200}
              autoComplete="off"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="mt-1 h-11 text-start text-base"
            />
          </div>
        </NoteForm>
      ) : form ? (
        <Freeze
          key={form}
          lift={form === "unfreeze"}
          busy={busy}
          refused={refused}
          onCancel={() => show(null)}
          onSend={(note) =>
            void act({ step: form, id: r.id, note }, form === "freeze" ? t.froze : t.unfroze)
          }
        />
      ) : (
        <div className="space-y-2">
          <DutyNote refused={refused} />
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {r.stage === "new" && (
              <Button
                className="min-h-11"
                disabled={busy}
                onClick={() => void act({ step: "follow", id: r.id }, t.followed)}
              >
                {t.follow}
              </Button>
            )}
            {r.stage === "escalated" && (
              <Button className="min-h-11" onClick={() => show("close")}>
                {t.close}
              </Button>
            )}
            {live && (
              <Button
                variant={r.stage === "following" ? "default" : "outline"}
                className="min-h-11"
                onClick={() => show("escalate")}
              >
                {r.stage === "escalated" ? t.escalateAgain : t.escalate}
              </Button>
            )}
            {child && (live || child.frozen) && (
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => show(child.frozen ? "unfreeze" : "freeze")}
              >
                {child.frozen ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
                {child.frozen ? t.unfreeze : t.freeze}
              </Button>
            )}
          </div>
          {(r.stage === "new" || r.stage === "following") && (
            <p className="leading-6 text-muted-foreground">{t.closeRule}</p>
          )}
        </div>
      )}
    </div>
  );
}

function LinkChild({ busy, onLink }: { busy: boolean; onLink: (code: string) => void }) {
  const t = useCopy(PROTECTION_COPY);
  const id = useId();
  const [code, setCode] = useState("");
  return (
    <form
      className="rounded-xl border border-dashed border-border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) onLink(code.trim());
      }}
    >
      <p className="flex items-center gap-2 font-bold">
        <Link2 className="size-4 shrink-0" aria-hidden="true" />
        {t.link}
      </p>
      <p id={`${id}-lead`} className="mt-1 leading-6 text-muted-foreground">
        {t.linkLead}
      </p>
      <label htmlFor={id} className="mt-2 block font-semibold">
        {t.linkField}
      </label>
      <div className="mt-1 flex gap-2">
        <Input
          id={id}
          dir="ltr"
          maxLength={60}
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-describedby={`${id}-lead`}
          className="h-11 min-w-0 flex-1 text-start text-base"
        />
        <Button
          type="submit"
          variant="outline"
          className="min-h-11 shrink-0"
          disabled={busy || !code.trim()}
        >
          {t.linkSend}
        </Button>
      </div>
    </form>
  );
}

function Pick<V extends string>({
  legend,
  all,
  names,
  at,
  onPick,
}: {
  legend: string;
  all: readonly V[];
  names: Record<V, string>;
  at: V;
  onPick: (v: V) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-bold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {all.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={at === v}
            onClick={() => onPick(v)}
            className={cn(
              "min-h-11 rounded-full border px-4 font-bold",
              at === v
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background",
            )}
          >
            {names[v]}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Freeze({
  lift,
  ...rest
}: {
  lift: boolean;
  busy: boolean;
  refused: Refused | null;
  onSend: (note: string) => void;
  onCancel: () => void;
}) {
  const t = useCopy(PROTECTION_COPY);
  return (
    <NoteForm
      label={lift ? t.unfreezeNote : t.freezeNote}
      hint={
        <>
          <EyeOff className="inline size-3.5" aria-hidden="true" /> {t.noteHint}
        </>
      }
      submit={lift ? t.confirmUnfreeze : t.confirmFreeze}
      {...rest}
    />
  );
}

function Frozen({ rows }: { rows: ProtectionBoard["frozen"] }) {
  const t = useCopy(PROTECTION_COPY);
  return (
    <section aria-labelledby="protection-frozen" className={DESK_CARD}>
      <h2 id="protection-frozen" className="scroll-mt-32 text-lg font-bold">
        {t.frozenTitle}
      </h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.frozenLead}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm leading-7">{t.frozenNone}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {rows.map((f) => (
            <FrozenRow key={f.id} f={f} />
          ))}
        </ul>
      )}
    </section>
  );
}

function FrozenRow({ f }: { f: ProtectionBoard["frozen"][number] }) {
  const t = useCopy(PROTECTION_COPY);
  const { busy, refused, setRefused, step } = useStep(f.id, "protection-frozen");
  const [open, setOpen] = useState(false);
  return (
    <li className="space-y-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1 font-bold">{t.file(isolate(f.file))}</span>
        {!open && (
          <Button
            variant="outline"
            className="min-h-11"
            aria-label={t.named(t.unfreeze, f.file)}
            onClick={() => setOpen(true)}
          >
            {t.unfreeze}
          </Button>
        )}
      </div>
      {open && (
        <Freeze
          lift
          busy={busy}
          refused={refused}
          onCancel={() => {
            setRefused(null);
            setOpen(false);
          }}
          onSend={(note) => void step({ step: "unfreeze", id: f.id, note }, t.unfroze)}
        />
      )}
    </li>
  );
}

function Log() {
  const t = useCopy(PROTECTION_COPY);
  const when = useWhen();
  const fetchLog = useServerFn(getProtectionLog);
  const q = useQuery({ queryKey: [...KEY, "log"], queryFn: () => fetchLog() });
  return (
    <section aria-labelledby="protection-log" className={DESK_CARD}>
      <h2 id="protection-log" className="text-lg font-bold">
        {t.log}
      </h2>
      <div className="mt-3">
        <DutyRead
          data={q.data}
          failed={q.isError}
          onRetry={() => void q.refetch()}
          children={(rows) =>
            rows.length === 0 ? (
              <p className="text-sm leading-7 text-muted-foreground">{t.logNone}</p>
            ) : (
              <ol className="max-h-96 space-y-3 overflow-y-auto" tabIndex={0} aria-label={t.log}>
                {rows.map((l) => (
                  <li key={l.id} className="border-s-2 border-primary/30 ps-3 text-sm">
                    <span className="font-bold">{t.steps[l.step] ?? l.step}</span>{" "}
                    <bdi dir="ltr" className="font-mono text-xs">
                      {l.ref}
                    </bdi>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {l.file && <>{t.file(isolate(l.file))} · </>}
                      {when(l.at)}
                    </span>
                  </li>
                ))}
              </ol>
            )
          }
        />
      </div>
    </section>
  );
}
