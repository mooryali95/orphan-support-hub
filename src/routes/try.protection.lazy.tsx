import { createLazyFileRoute } from "@tanstack/react-router";
import { Clock, EyeOff, Lock, LockOpen, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { BandFigure } from "@/components/kit/RoleBand";
import { TryRoleHeader } from "@/components/try/TryRoleHeader";
import { Button } from "@/components/ui/button";
import { StateChip, type ChipTone } from "@/components/ui/state-chip";
import { countryName } from "@/lib/countries";
import { jumpTo } from "@/lib/jump-to";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import {
  CHILD_CARDS,
  isOverdue,
  loadProtection,
  NO_PROTECTION,
  noteOk,
  protectionStep,
  REPORTS,
  refocus,
  saveProtection,
  sortReports,
  stageOf,
  TARGETS,
  type ProtectionStep,
  type Report,
  type ReportStage,
  type Target,
} from "@/lib/try-new-roles";
import { useTrialValue } from "@/lib/try-role-state";
import { cn } from "@/lib/utils";

export const Route = createLazyFileRoute("/try/protection")({ component: TryProtection });

const COPY = defineCopy("routes/try.protection", {
  ar: {
    role: "مسؤول الحماية",
    title: "بلاغات حماية الطفل",
    lead: "يقرأ البلاغات ويتابعها حتى تُغلق، ويجمّد ملفّ الطفل حين يلزم. ولا يرى المال ولا بيانات الكافلين ولا ملفّات بقيّة الأطفال.",
    sample: "بلاغاتٌ وأسماءٌ مستعارة، وما تفعله هنا يبقى في متصفّحك وحده ولا يصل أحداً.",
    real: "الدور قيد الإعداد حساباً مستقلاً عن الإدارة. واليوم يقرأ البلاغات مديرٌ يُسمّى مسؤول حماية",
    fNew: "بلاغات تنتظر أوّل ردّ",
    fLate: "تجاوزت موعد الردّ",
    fOpen: "بلاغات قيد المتابعة",
    fFrozen: "ملفّات مجمّدة",
    queue: "البلاغات",
    queueLead: "المتأخّر أوّلاً. افتح البلاغ لتقرأ نصّه.",
    allDone: "لا بلاغ ينتظر أوّل ردّ.",
    general: "بلاغ عامّ لا يخصّ طفلاً بعينه",
    file: (f: string) => `ملفّ ${f}`,
    now: "وصل قبل أقلّ من ساعة",
    ago: pluralOf(
      {
        one: "وصل قبل ساعة",
        two: "وصل قبل ساعتين",
        few: "وصل قبل {0} ساعات",
        many: "وصل قبل {0} ساعة",
        other: "وصل قبل {0} ساعة",
      },
      0,
      "ar",
    ),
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
    from: "المُبلِّغ:",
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
    follow: "ابدأ المتابعة",
    escalate: "صعّد البلاغ",
    close: "أغلق البلاغ",
    closeRule: "لا يُغلق البلاغ قبل تسجيل التصعيد.",
    freeze: "جمّد ملفّ الطفل",
    unfreeze: "ارفع التجميد",
    frozen: "الملفّ مجمّد",
    to: "إلى من؟",
    targets: {
      wamy: "مسؤول الحماية في الندوة",
      country_office: "مدير مكتب الدولة",
      child_services: "خدمات رعاية الطفل الرسمية",
      police: "الشرطة",
    } as Record<Target, string>,
    escalateNote: "ما الذي أُبلغ ومتى؟",
    freezeNote: "سبب التجميد",
    noteHint: "عشرة أحرفٍ على الأقل. يُحفظ في سجلّ الحماية وحده.",
    confirmEscalate: "سجّل التصعيد",
    confirmFreeze: "أكّد التجميد",
    cancel: "إلغاء",
    frozenTitle: "الملفّات المجمّدة",
    frozenLead: "الطفل لا يظهر في الدليل، ولا تبدأ له كفالة جديدة. ولا يُقال لأحدٍ غيرك السبب.",
    frozenNone: "لا ملفّ مجمّد الآن.",
    log: "سجلّ الحماية",
    logNone: "كلّ خطوةٍ تتّخذها تُسجَّل هنا باسمك ووقتها.",
    steps: {
      follow: "بدأت متابعة",
      escalate: "صُعِّد",
      close: "أُغلق",
      freeze: "جُمّد ملفّ",
      unfreeze: "رُفع التجميد عن ملفّ",
    } as Record<ProtectionStep, string>,
    simulated: "محاكاة: لم يصل شيءٌ أحداً",
  },
  en: {
    role: "Safeguarding officer",
    title: "Safeguarding reports",
    lead: "Reads reports and follows them until they are closed, and freezes a child's file when needed. Never sees money, sponsors' details or other children's files.",
    sample:
      "Reports and names are fictional, and what you do here stays in your browser and reaches nobody.",
    real: "this role is being prepared as an account separate from administration. Today an admin named as safeguarding officer reads the reports",
    fNew: "Awaiting a first response",
    fLate: "Past the response time",
    fOpen: "Being followed up",
    fFrozen: "Frozen files",
    queue: "Reports",
    queueLead: "Overdue first. Open a report to read its text.",
    allDone: "No report is waiting for a first response.",
    general: "A general report, not about one child",
    file: (f: string) => `File ${f}`,
    now: "Arrived less than an hour ago",
    ago: pluralOf({ one: "Arrived {0} hour ago", other: "Arrived {0} hours ago" }),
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
    from: "Reported by:",
    child: "The child's basic details",
    age: pluralOf({ one: "{0} year old", other: "{0} years old" }),
    follow: "Start follow-up",
    escalate: "Escalate",
    close: "Close report",
    closeRule: "A report never closes before an escalation is recorded.",
    freeze: "Freeze the child's file",
    unfreeze: "Lift the freeze",
    frozen: "File frozen",
    to: "To whom?",
    targets: {
      wamy: "WAMY safeguarding lead",
      country_office: "Country office lead",
      child_services: "Child services",
      police: "Police",
    } as Record<Target, string>,
    escalateNote: "What was reported, and when?",
    freezeNote: "Reason for the freeze",
    noteHint: "At least ten characters. Kept in the safeguarding log only.",
    confirmEscalate: "Record the escalation",
    confirmFreeze: "Confirm the freeze",
    cancel: "Cancel",
    frozenTitle: "Frozen files",
    frozenLead:
      "The child leaves the directory and no new sponsorship starts. Nobody but you is told why.",
    frozenNone: "No file is frozen now.",
    log: "Safeguarding log",
    logNone: "Every step you take is recorded here with your name and the time.",
    steps: {
      follow: "Follow-up started",
      escalate: "Escalated",
      close: "Closed",
      freeze: "File frozen",
      unfreeze: "Freeze lifted from file",
    } as Record<ProtectionStep, string>,
    simulated: "Simulated: nothing reached anyone",
  },
});

const STAGE_TONE: Record<ReportStage, ChipTone> = {
  new: "warning",
  following: "info",
  escalated: "info",
  closed: "success",
};

/**
 * واجهة مسؤول الحماية في العرض: طابور البلاغات بالمتأخّر أوّلاً، ونصّ البلاغ لا يظهر إلا بفتحه،
 * وبيانات الطفل بطاقةٌ تأتي مع بلاغه وحده. لا قائمة أطفالٍ هنا ولا رقم مال.
 */
function TryProtection() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const state = useTrialValue(loadProtection, NO_PROTECTION);
  const [openRef, setOpenRef] = useState<string | null>(null);

  const step = (kind: ProtectionStep, about: string) => {
    saveProtection(protectionStep(state, kind, about, new Date().toISOString()));
    toast.success(`${t.steps[kind]} ${about}`, { description: t.simulated });
    refocus(openRef ?? "protection-frozen");
  };

  const list = sortReports(state);
  const count = (s: ReportStage) => REPORTS.filter((r) => stageOf(state, r) === s).length;
  const frozen = CHILD_CARDS.filter((c) => state.frozen[c.file]);
  const next = list.find((r) => stageOf(state, r) === "new")?.ref;
  const late = REPORTS.filter((r) => isOverdue(state, r)).length;
  const toQueue = () => jumpTo("protection-queue");
  const figures: BandFigure[] = [
    { label: t.fNew, value: String(count("new")), dot: "bg-gold", onClick: toQueue },
    {
      label: t.fLate,
      value: String(late),
      dot: late ? "bg-destructive" : undefined,
      onClick: toQueue,
    },
    {
      label: t.fOpen,
      value: String(count("following") + count("escalated")),
      dot: "bg-gold-soft",
      onClick: toQueue,
    },
    { label: t.fFrozen, value: String(frozen.length), onClick: () => jumpTo("protection-frozen") },
  ];

  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale, {
      numberingSystem: "latn",
      dateStyle: "medium",
      timeStyle: "short",
    });

  return (
    <div>
      <TryRoleHeader
        role={t.role}
        title={t.title}
        lead={t.lead}
        real={t.real}
        sample={t.sample}
        icon={<ShieldAlert />}
        figures={figures}
      />

      <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section aria-labelledby="protection-queue">
          <h2 id="protection-queue" className="scroll-mt-32 text-lg font-bold">
            {t.queue}
          </h2>
          <p className="mt-1 text-sm leading-7 text-muted-foreground" role="status">
            {next ? t.queueLead : t.allDone}
          </p>
          <ul className="mt-4 grid gap-3">
            {list.map((r, i) => {
              const stage = stageOf(state, r);
              const isOpen = openRef === r.ref;
              const overdue = isOverdue(state, r);
              return (
                <li
                  key={r.ref}
                  id={r.ref}
                  style={{ animationDelay: `${Math.min(i, 5) * 110 + 240}ms` }}
                  className={cn(
                    "reveal rounded-2xl border border-border bg-card p-4 shadow-soft focus-visible:outline-2 focus-visible:outline-ring",
                    r.ref === next && "border-s-4 border-s-primary",
                    stage === "closed" && "bg-secondary/40 shadow-none",
                  )}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <bdi dir="ltr" className="font-mono text-sm font-bold">
                          {r.ref}
                        </bdi>
                        <StateChip tone={STAGE_TONE[stage]}>{t.stage[stage]}</StateChip>
                        {overdue && <StateChip tone="danger">{t.late}</StateChip>}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm leading-7 text-muted-foreground">
                        <span>{r.file ? t.file(`\u2068${r.file}\u2069`) : t.general}</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3.5" aria-hidden="true" />
                          {r.hours === 0 ? t.now : t.ago(r.hours)}
                        </span>
                      </p>
                    </div>
                    <Button
                      variant={r.ref === next && !isOpen ? "default" : "outline"}
                      className="min-h-11 w-full sm:w-auto sm:shrink-0"
                      aria-expanded={isOpen}
                      aria-label={t.named(isOpen ? t.hide : t.open, r.ref)}
                      onClick={() => setOpenRef(isOpen ? null : r.ref)}
                    >
                      {isOpen ? t.hide : t.open}
                    </Button>
                  </div>
                  {isOpen && (
                    <ReportView
                      key={r.ref}
                      r={r}
                      stage={stage}
                      frozen={!!r.file && !!state.frozen[r.file]}
                      onStep={step}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <div className="grid gap-6">
          <section
            aria-labelledby="protection-frozen"
            className="rounded-2xl border border-border bg-card p-5 shadow-soft"
          >
            <h2 id="protection-frozen" className="scroll-mt-32 text-lg font-bold">
              {t.frozenTitle}
            </h2>
            <p className="mt-1 text-sm leading-7 text-muted-foreground">{t.frozenLead}</p>
            {frozen.length === 0 ? (
              <p className="mt-3 text-sm leading-7">{t.frozenNone}</p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {frozen.map((c) => (
                  <li key={c.file} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                    <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 flex-1 font-bold">
                      {t.file(`\u2068${c.file}\u2069`)}
                    </span>
                    <Button
                      variant="outline"
                      className="min-h-11"
                      aria-label={t.named(t.unfreeze, c.file)}
                      onClick={() => step("unfreeze", c.file)}
                    >
                      {t.unfreeze}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section
            aria-labelledby="protection-log"
            className="rounded-2xl border border-border bg-card p-5 shadow-soft"
          >
            <h2 id="protection-log" className="text-lg font-bold">
              {t.log}
            </h2>
            {state.log.length === 0 ? (
              <p className="mt-2 text-sm leading-7 text-muted-foreground">{t.logNone}</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {state.log.map((l) => (
                  <li
                    key={l.at + l.step + l.about}
                    className="border-s-2 border-primary/30 ps-3 text-sm"
                  >
                    <span className="font-bold">{t.steps[l.step]}</span>{" "}
                    <bdi dir="ltr" className="font-mono text-xs">
                      {l.about}
                    </bdi>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {when(l.at)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function ReportView({
  r,
  stage,
  frozen,
  onStep,
}: {
  r: Report;
  stage: ReportStage;
  frozen: boolean;
  onStep: (step: ProtectionStep, about: string) => void;
}) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const lang = locale === "ar" ? "ar" : "en";
  const [form, setForm] = useState<"escalate" | "freeze" | null>(null);
  const [to, setTo] = useState<Target>("wamy");
  const [note, setNote] = useState("");
  const child = CHILD_CARDS.find((c) => c.file === r.file);
  const show = (f: "escalate" | "freeze" | null) => {
    setForm(f);
    setNote("");
  };

  return (
    <div className="mt-4 space-y-4 border-t border-border pt-4 text-sm">
      <div>
        <p className="text-base leading-8 text-pretty">{r.text[lang]}</p>
        <p className="mt-1 text-muted-foreground">
          {t.from} {r.from[lang]}
        </p>
      </div>

      {child && (
        <div className="rounded-xl bg-secondary/60 px-3 py-2 leading-7">
          <p className="text-xs font-bold text-muted-foreground">{t.child}</p>
          <p className="flex flex-wrap items-center gap-x-2">
            <span className="font-bold">{child.name[lang]}</span>
            <span>
              · {t.age(child.age)} · {countryName(child.country, locale)}
            </span>
            {frozen && <StateChip tone="warning">{t.frozen}</StateChip>}
          </p>
        </div>
      )}

      {form ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!noteOk(note)) return;
            onStep(form, form === "freeze" ? (r.file ?? "") : r.ref);
            show(null);
          }}
        >
          {form === "escalate" && (
            <fieldset>
              <legend className="mb-2 font-bold">{t.to}</legend>
              <div className="flex flex-wrap gap-2">
                {TARGETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={to === v}
                    onClick={() => setTo(v)}
                    className={cn(
                      "min-h-11 rounded-full border px-4 font-bold",
                      to === v
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background",
                    )}
                  >
                    {t.targets[v]}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <label className="block">
            <span className="font-bold">{form === "escalate" ? t.escalateNote : t.freezeNote}</span>
            <textarea
              autoFocus
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              aria-describedby={`${r.ref}-hint`}
              className="mt-1 w-full rounded-xl border border-input bg-background px-3 py-2 text-base"
            />
          </label>
          <p
            id={`${r.ref}-hint`}
            className="flex items-start gap-2 leading-6 text-muted-foreground"
          >
            <EyeOff className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
            {t.noteHint}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11" disabled={!noteOk(note)}>
              {form === "escalate" ? t.confirmEscalate : t.confirmFreeze}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => show(null)}>
              {t.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {stage === "new" && (
              <Button className="min-h-11" onClick={() => onStep("follow", r.ref)}>
                {t.follow}
              </Button>
            )}
            {stage === "following" && (
              <Button className="min-h-11" onClick={() => show("escalate")}>
                {t.escalate}
              </Button>
            )}
            {stage === "new" && (
              <Button variant="outline" className="min-h-11" onClick={() => show("escalate")}>
                {t.escalate}
              </Button>
            )}
            {stage === "escalated" && (
              <Button className="min-h-11" onClick={() => onStep("close", r.ref)}>
                {t.close}
              </Button>
            )}
            {r.file && (
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => (frozen ? onStep("unfreeze", r.file!) : show("freeze"))}
              >
                {frozen ? (
                  <LockOpen className="size-4" aria-hidden="true" />
                ) : (
                  <Lock className="size-4" aria-hidden="true" />
                )}
                {frozen ? t.unfreeze : t.freeze}
              </Button>
            )}
          </div>
          {(stage === "new" || stage === "following") && (
            <p className="mt-2 leading-6 text-muted-foreground">{t.closeRule}</p>
          )}
        </div>
      )}
    </div>
  );
}
