import { displayCode, isDemoCode } from "@/lib/demo-label";
import { useQueries } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  CircleCheck,
  FileText,
  GraduationCap,
  HeartHandshake,
  ImageIcon,
  Package,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import { lazy, type ReactNode, Suspense, useEffect, useMemo, useState } from "react";

import { MuralImage, registerFor } from "@/components/brand/MuralImage";
import { Name } from "@/components/kit/Name";
import { VerificationBadge } from "@/components/orphans/VerificationBadge";
import { useLedgers } from "@/components/sponsorship/ledger-query";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { endingOn, useStateWords } from "@/components/sponsorship/state-words";
import { pausedOpenly, useStatusLabel } from "@/components/sponsorship/status-copy";
import { PanelState } from "@/components/ui/panel-state";
import { Skeleton } from "@/components/ui/skeleton";
import { ConstellationSlot } from "@/components/impact/ConstellationSlot";
import { NearView } from "@/components/NearView";
import { freshStarIds } from "@/lib/impact-constellation";
import { KindSwitch } from "@/components/impact/KindSwitch";
import { MonthStrip } from "@/components/impact/MonthStrip";
import { StepChain, type ChainStep } from "@/components/impact/SupportImpactParts";
import { captionOf } from "@/lib/child-updates";
import { listChildUpdates } from "@/lib/child-updates.functions";
import { demoOnly, useDataFn, useDataKey } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import { listReports } from "@/lib/impact.functions";
import { formatDate, formatMoney, fundingPercent, moneyMonth, riyadhToday } from "@/lib/format";
import {
  evidenceFromLedger,
  monthNow,
  stripMonths,
  sortEvidence,
  type EvidenceMonth,
} from "@/lib/impact-evidence";
import {
  countKinds,
  pickRecord,
  groupByMonth,
  IMPACT_KINDS,
  mergeRecord,
  showKindFilter,
  supportRecord,
  type ImpactKind,
  type KindFilter,
  type QualificationStage,
  type SupportRecordRow,
} from "@/lib/impact-record";
import type { InKindImpact, QualificationImpact } from "@/lib/support-impact";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import type { MySponsorship } from "@/lib/sponsorships.functions";
import { trialRoute } from "@/lib/trial-gate";
import { cn } from "@/lib/utils";

/** لكفالةٍ موقوفة بلا موعد وحدها: ما أوقف خصمها، بدل «موقوفة» مجرّدة */
const ChargeStopLine = lazy(() =>
  import("@/components/sponsorship/ChargeStop").then((m) => ({ default: m.ChargeStopLine })),
);

const COPY = defineCopy("components/impact/MyChildrenNow", {
  ar: {
    title: "أطفالك هذا الشهر",
    lead: "كلّ طفلٍ بحال شهره كما قيّدته المنصّة: دُفع، ثم حُوِّل، ثم وصل بمستند.",
    leadUntold: "ما دفعته لكلّ طفل. لا نعرض خبر التحويل هنا بعد.",
    delivered: (month: string) => `وصلت كفالة ${month} بمستند تسليم.`,
    transferred: (month: string) =>
      `حُوِّلت كفالة ${month} إلى الجهة الميدانية، وننتظر مستند التسليم.`,
    paid: (month: string) => `دُفعت كفالة ${month}، ولم يُسجَّل تحويلها بعد.`,
    paidOnly: (month: string) => `دُفعت كفالة ${month}.`,
    issue: (month: string) => `تعذّر تحصيل كفالة ${month}؛ تجد الإجراء في أعلى الصفحة.`,
    refunded: (month: string) => `رُدّت إليك دفعة ${month}.`,
    starting: "بدأت كفالتك، وأوّل شهرٍ مدفوع يكون هنا بعد تسجيله.",
    pending: "تنتظر إتمام الدفع لتبدأ.",
    open: (name: string) => `رحلة ${name}`,
    since: (month: string) => `في كفالتك منذ ${month}`,
    cadence: { monthly: "شهريًّا", one_time: "مرّةً واحدة", partial: "شهريًّا" } as Record<
      MySponsorship["type"],
      string
    >,
    steps: ["دُفع", "حُوِّل", "وصل"],
    scheduled: "ليس بعد",
    stepsLabel: "مراحل الشهر",
    strip: (delivered: number, total: number) => `وصل بمستند: ${delivered} من ${total}`,
    more: pluralOf(
      {
        one: "وبقية أطفالك: طفلٌ آخر",
        two: "وبقية أطفالك: طفلان آخران",
        few: "وبقية أطفالك: {0} أطفال آخرين",
        many: "وبقية أطفالك: {0} طفلًا آخرين",
        other: "وبقية أطفالك: {0} طفل آخر",
      },
      0,
      "ar",
    ),
    fresh: "جديد",
    freshHint: "جديد منذ زيارتك الأخيرة",
    done: "تمّ",
    notYet: "لم يتمّ بعد",
    latestTitle: "سجلّ الأثر",
    latestEmpty: "لم يُقيَّد شهرٌ بعد. أوّل دفعةٍ تظهر هنا حين تُقيَّد.",
    freshCount: pluralOf(
      {
        one: "قيدٌ واحد جديد منذ زيارتك الأخيرة",
        two: "قيدان جديدان منذ زيارتك الأخيرة",
        few: "{0} قيود جديدة منذ زيارتك الأخيرة",
        many: "{0} قيدًا جديدًا منذ زيارتك الأخيرة",
        other: "{0} قيد جديد منذ زيارتك الأخيرة",
      },
      0,
      "ar",
    ),
    nothingNew: "لا جديد منذ زيارتك الأخيرة.",
    firstVisit: "هذا ما قُيِّد حتى اليوم، والجديد يُعلَّم في زيارتك القادمة.",
    statement: "كشف السنة",
    proof: "افتح الدليل",
    state: { 1: "دُفع", 2: "حُوِّل للجهة الميدانية", 3: "وصل بمستند" } as Record<1 | 2 | 3, string>,
    receipt: "إيصال",
    full: "السجلّ الكامل",
    report: (period: string) => `تقرير تقدّم معتمد: ${period}`,
    update: "تحديثٌ جديد من الجهة الميدانية",
    titleAll: "عطاؤك هذا الشهر",
    leadAll:
      "كلّ عطاءٍ بدليله: الكفالة المادية مالٌ وصل بمستند، والتأهيل تطوّرٌ يُقاس، والعيني تسليمٌ موثّق.",
    leadAllUntold:
      "كلّ عطاءٍ بما قُيِّد له: الكفالة بما دُفع، والتأهيل بما قيس، والعيني بتسليمه الموثّق. لا نعرض خبر تحويل الكفالة هنا بعد.",
    filter: "اعرض في السجلّ",
    all: "الكل",
    showKind: (kind: string, n: number) => `اعرض سجلّ ${kind} كاملًا (${n} أخرى)`,
    kind: { sponsorship: "كفالة", qualification: "تأهيل", in_kind: "عيني" } as Record<
      ImpactKind,
      string
    >,
    qStage: {
      supervisor: "سُجّل التعهّد، وبانتظار تعيين مشرف",
      before: "المشرف معيَّن، والتالي القياس القبلي",
      sessions: "قيست السمات قبل الرحلة، والجلسات جارية",
      after: "اكتملت الجلسات، والتالي القياس البعدي",
      complete: "تمّت الرحلة: قيست السمات قبلها وبعدها",
      area: "تطوّر المكان مجتمعاً",
    } as Record<QualificationStage, string>,
    sessions: (held: number, planned: number) => `${held} من ${planned} جلسة قُبل مخرَجها`,
    kState: {
      1: "سُجّل التعهّد العيني",
      2: "يجهّزه المكتب المحلي",
      3: "سُلِّم بمستند",
    } as Record<1 | 2 | 3, string>,
    kPaid: "مدفوع، ينتظر التجهيز",
    ref: "مرجع المستند",
    proofKind: {
      sponsorship: "افتح سجلّ المال",
      qualification: "افتح التطوّر المقيس",
      in_kind: "افتح التسليم الموثّق",
    } as Record<ImpactKind, string>,
  },
  en: {
    title: "Your children this month",
    lead: "Each child with their month as the platform recorded it: paid, then transferred, then delivered with a document.",
    leadUntold: "What you paid for each child. We don't show transfer news here yet.",
    delivered: (month: string) => `${month}'s support reached them with a delivery document.`,
    transferred: (month: string) =>
      `${month}'s support was sent to the field organization; the delivery document is awaited.`,
    paid: (month: string) => `${month} is paid. No transfer is recorded yet.`,
    paidOnly: (month: string) => `${month} is paid.`,
    issue: (month: string) =>
      `${month} could not be collected; the action is at the top of the page.`,
    refunded: (month: string) => `Your ${month} payment was refunded to you.`,
    starting: "Your sponsorship has begun; the first paid month is here once recorded.",
    pending: "Waiting for payment to begin.",
    open: (name: string) => `${name}'s journey`,
    since: (month: string) => `In your care since ${month}`,
    cadence: { monthly: "monthly", one_time: "once", partial: "monthly" } as Record<
      MySponsorship["type"],
      string
    >,
    steps: ["Paid", "Sent", "Delivered"],
    scheduled: "Not yet",
    stepsLabel: "Stages of the month",
    strip: (delivered: number, total: number) =>
      `Delivered with a document: ${delivered} of ${total}`,
    more: pluralOf({
      one: "And the rest of your children: one more",
      other: "And the rest of your children: {0} more",
    }),
    fresh: "New",
    freshHint: "New since your last visit",
    done: "done",
    notYet: "not yet",
    latestTitle: "Impact record",
    freshCount: pluralOf({
      one: "One new entry since your last visit",
      other: "{0} new entries since your last visit",
    }),
    nothingNew: "Nothing new since your last visit.",
    firstVisit: "This is what is on record so far; new entries are marked on your next visit.",
    statement: "Year statement",
    proof: "Open the proof",
    latestEmpty: "No month recorded yet. The first payment appears here once recorded.",
    state: { 1: "Paid", 2: "Sent to the field", 3: "Delivered with a document" } as Record<
      1 | 2 | 3,
      string
    >,
    receipt: "Receipt",
    full: "Full record",
    report: (period: string) => `Approved progress report: ${period}`,
    update: "A new update from the field organization",
    titleAll: "Your giving this month",
    leadAll:
      "Each gift with its own proof: sponsorship is money delivered with a document, qualification is measured development, and in-kind giving is a documented delivery.",
    leadAllUntold:
      "Each gift with what is recorded for it: sponsorship by what you paid, qualification by what was measured, and in-kind giving by its documented delivery. We don't show sponsorship transfer news here yet.",
    filter: "Show in the record",
    all: "All",
    showKind: (kind: string, n: number) => `Show all ${kind} entries (${n} more)`,
    kind: {
      sponsorship: "Sponsorship",
      qualification: "Qualification",
      in_kind: "In-kind",
    } as Record<ImpactKind, string>,
    qStage: {
      supervisor: "Pledge recorded; a supervisor is yet to be assigned",
      before: "Supervisor assigned; the baseline measurement is next",
      sessions: "Traits measured before the journey; sessions under way",
      after: "Sessions complete; the final measurement is next",
      complete: "Journey complete: traits measured before and after",
      area: "Development of the place as a whole",
    } as Record<QualificationStage, string>,
    sessions: (held: number, planned: number) => `${held} of ${planned} sessions accepted`,
    kState: {
      1: "In-kind pledge recorded",
      2: "Being prepared by the local office",
      3: "Delivered with a document",
    } as Record<1 | 2 | 3, string>,
    kPaid: "Paid, waiting for preparation",
    ref: "Document reference",
    proofKind: {
      sponsorship: "Open the money record",
      qualification: "Open the measured progress",
      in_kind: "Open the documented delivery",
    } as Record<ImpactKind, string>,
  },
});

/** how many child tiles the hero shows before pointing to the cards below */
const HERO_CHILDREN = 3;

/* per-viewer convenience only: which month stage each row stood at on this device's last visit */
const SEEN_KEY = (demo: boolean) => `kh-impact-seen:v1:${demo ? "try" : "live"}`;
type Seen = Record<string, number>;
function readSeen(key: string): Seen | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return v && typeof v === "object" ? (v as Seen) : null;
  } catch {
    return null;
  }
}
function writeSeen(key: string, rows: EvidenceMonth[]) {
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify(Object.fromEntries(rows.map((r) => [r.id, r.issue ? 0 : r.reached]))),
    );
  } catch {
    /* storage denied: the strip simply says «first visit» next time */
  }
}

function journeyLink(id: string, demo: boolean, month?: string) {
  const hash = month ? { hash: `m-${month}` } : {};
  return demo
    ? { to: trialRoute(`/try/sponsorships/${encodeURIComponent(id)}`), ...hash }
    : { to: "/sponsorships/$sponsorshipId" as const, params: { sponsorshipId: id }, ...hash };
}

function statementLink(demo: boolean) {
  const year = riyadhToday().slice(0, 4);
  return demo
    ? { to: trialRoute(`/try/statements/${year}`) }
    : { to: "/statements/$year" as const, params: { year } };
}

/** «3 نوفمبر»: day and month only, in the reader's numerals */
function shortDate(iso: string, locale: string): { iso: string; text: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return { iso: riyadhToday(d), text: formatDate(iso, locale, "day") };
}

/** one row of «سجلّ الأثر»: a money month, an approved report or a field update */
type RecordRow = {
  id: string;
  /** YYYY-MM the row is grouped under */
  month: string;
  /** sort key, newest first */
  at: string;
  child: string;
  sponsorshipId?: string | undefined;
  kind: "sponsorship";
  entry: "money" | "report" | "update";
  text: string;
  money?: EvidenceMonth;
};
type Row = RecordRow | SupportRecordRow;

/** each kind's marker: an icon with its text label, never colour alone */
const KIND_ICON: Record<ImpactKind, LucideIcon> = {
  sponsorship: HeartHandshake,
  qualification: GraduationCap,
  in_kind: Package,
};

/**
 * رأس «أثري»: الطفل أوّلاً. لكلّ طفلٍ رسمه واسمه وشارة توثيقه وجملةٌ واحدة عن شهره، ثم آخر ما
 * قُيِّد، وعلى ما تقدّم منذ آخر فتحٍ على هذا الجهاز علامة «جديد» بدل لوحةٍ مستقلّة.
 * كلّه من سجلّ الكفالة نفسه (`sponsor.ledger`)، فلا نسبة ولا رقم لا يسنده قيد.
 */
export function MyChildrenNow({
  list,
  sample = false,
  below,
  support,
  kindCards,
  initialKind = "all",
  className,
}: {
  list: MySponsorship[];
  /** the donor's qualification and in-kind pledges: their rows join «سجلّ الأثر» */
  support?: { qualification: QualificationImpact[]; inKind: InKindImpact[] };
  /** the programme and delivery cards, set after the children in the first section */
  kindCards?: ReactNode;
  /** the record's filter on arrival (a `?kind=` link) */
  initialKind?: KindFilter;
  /** what sits under a child's card, outside its link: whose behalf the gift is on, a follow up */
  below?: (childId: string, sponsorshipId: string) => ReactNode;
  /** trial: the page's one sample banner says so; no chip repeats here */
  sample?: boolean;
  className?: string;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const demo = useDemo();
  const statusLabel = useStatusLabel();
  const words = useStateWords();
  const shown = list.filter((s) => s.orphan);
  const started = shown.filter((s) => s.status !== "pending_payment");
  const ledgers = useLedgers(started.map((s) => s.id));
  const loading = ledgers.some((q) => q.isLoading);
  const rows = useMemo(
    () => ledgers.flatMap((q) => (q.data?.ledger ? evidenceFromLedger(q.data.ledger) : [])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ledgers.map((q) => q.dataUpdatedAt).join()],
  );
  const past = rows.filter((r) => !r.upcoming);
  // ما لم تُفتح دولة الطفل لا يُذكر تحويلٌ ولا محطّاته، ولا «لم يُسجَّل»: قد يكون سُجّل
  const told = rows.some((r) => r.told !== false);
  const toldOf = (id: string) => rows.every((r) => r.sponsorshipId !== id || r.told !== false);

  // approved progress reports and child updates join the money record in «آخر ما قُيِّد»
  const fetchReports = useDataFn("impact.reports", listReports);
  const fetchUpdates = useDataFn("sponsor.childUpdates", listChildUpdates);
  const reportKey = useDataKey(["reports"]);
  const updateKey = useDataKey(["child-updates"]);
  const kids = started.slice(0, HERO_CHILDREN).filter((s) => s.orphan);
  const reportQs = useQueries({
    queries: kids.map((s) => ({
      queryKey: [...reportKey, s.orphan!.id],
      queryFn: () => fetchReports({ data: { orphanId: s.orphan!.id } }),
      staleTime: 5 * 60_000,
    })),
  });
  const updateQs = useQueries({
    queries: kids.map((s) => ({
      queryKey: [...updateKey, s.orphan!.id],
      queryFn: () => fetchUpdates({ data: { orphanId: s.orphan!.id } }),
      staleTime: 8 * 60_000,
    })),
  });

  /* «وبقية أطفالك» opens the rest in place: the page carries one list of children, not two */
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState<KindFilter>(initialKind);
  useEffect(() => setFilter(initialKind), [initialKind]);
  const key = SEEN_KEY(demo);
  /* read once per mount: «since your last visit» compares against what was there before today */
  const [before, setBefore] = useState<Seen | null | undefined>(undefined);
  useEffect(() => setBefore(readSeen(key)), [key]);
  /* the trial's first visit borrows a sample earlier visit (`impact.previousVisit`), so the
     «جديد» marks show on real trial rows; live has no such seed and keeps «first visit» */
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    if (!demo || before !== null || loading || rows.length === 0 || seeded) return;
    setSeeded(true);
    void demoOnly<Seen>("impact.previousVisit", { data: { rows } }).then(
      (v) => v && setBefore(v),
      () => undefined,
    );
  }, [demo, before, loading, rows, seeded]);
  useEffect(() => {
    if (!loading && before !== undefined && rows.length > 0) writeSeen(key, rows);
  }, [loading, before, rows, key]);

  if (shown.length === 0) return null;

  const isFresh = (r: EvidenceMonth) =>
    !!before && !loading && !r.issue && r.reached > (before[r.id] ?? 0);
  const failed = ledgers.some((q) => q.isError);
  const retry = () => ledgers.forEach((q) => q.isError && void q.refetch());
  const month = (ym: string) => monthLabel(ym, locale);

  const money: RecordRow[] = sortEvidence(past.filter((r) => r.reached > 0)).map((r) => ({
    id: r.id,
    month: r.month,
    at: r.deliveredAt ?? r.paidAt ?? `${r.month}-01`,
    child: r.child,
    sponsorshipId: r.sponsorshipId,
    kind: "sponsorship",
    entry: "money",
    text: c.state[r.reached as 1 | 2 | 3],
    money: r,
  }));
  const extras: RecordRow[] = kids.flatMap((s, i): RecordRow[] => {
    const name = s.orphan!.display_name;
    const reps = (reportQs[i]?.data?.reports ?? [])
      .filter((r) => r.status === "approved")
      .map((r): RecordRow => {
        const at = r.published_at ?? r.created_at;
        return {
          id: `r-${r.id}`,
          month: moneyMonth(at),
          at,
          child: name,
          sponsorshipId: s.id,
          kind: "sponsorship",
          entry: "report",
          text: c.report(r.period),
        };
      });
    const ups = updateQs[i]?.data;
    const items = ups && "ok" in ups && ups.ok ? ups.data : [];
    return [
      ...reps,
      ...items.map((u): RecordRow => ({
        id: `u-${u.id}`,
        month: moneyMonth(u.at),
        at: u.at,
        child: name,
        sponsorshipId: s.id,
        kind: "sponsorship",
        entry: "update",
        text: captionOf(u, locale) || c.update,
      })),
    ];
  });
  const supportRows = support ? supportRecord(support.qualification, support.inKind) : [];
  const merged = mergeRecord<Row>([[...money, ...extras], supportRows]);
  const counts = countKinds(merged);
  const filtering = showKindFilter(counts);
  const picked = pickRecord(merged, filtering ? filter : "all");
  const record = picked.rows;
  const hiddenKinds =
    filtering && filter === "all" ? IMPACT_KINDS.filter((k) => picked.hidden[k] > 0) : [];
  const groups = groupByMonth(record);
  const many = filtering;
  const freshCount = record.filter(
    (r) => r.kind === "sponsorship" && r.money && isFresh(r.money),
  ).length;
  const fullId =
    record.flatMap((r) =>
      r.kind === "sponsorship" && r.sponsorshipId ? [r.sponsorshipId] : [],
    )[0] ?? started[0]?.id;

  function sentence(s: MySponsorship): string {
    if (s.status === "pending_payment") return c.pending;
    if (s.status === "paused" && (s.paused_until || endingOn(s))) return words(s);
    if (s.status !== "active") return statusLabel(s.status);
    const mine = monthNow(rows, s.id);
    if (mine?.refunded) return c.refunded(month(mine.month));
    if (endingOn(s)) return words(s);
    if (mine?.issue) return c.issue(month(mine.month));
    if (!mine || mine.reached === 0) return c.starting;
    return mine.reached === 3
      ? c.delivered(month(mine.month))
      : mine.reached === 2
        ? c.transferred(month(mine.month))
        : (mine.told === false ? c.paidOnly : c.paid)(month(mine.month));
  }
  /** the month's line says it arrived: active, nothing odd, and the record has its delivery */
  function arrived(s: MySponsorship): boolean {
    if (s.status !== "active" || pausedOpenly(s) || endingOn(s)) return false;
    const mine = monthNow(rows, s.id);
    return !!mine && !mine.refunded && !mine.issue && mine.reached === 3;
  }
  const yearOf = (s: MySponsorship) => stripMonths(rows, s.id);
  function stepsOf(s: MySponsorship): ChainStep[] {
    const mine = monthNow(rows, s.id);
    const reached = mine && !mine.issue ? mine.reached : 0;
    const dates = [mine?.paidAt, null, mine?.deliveredAt];
    return c.steps.map((label, k) => ({
      label,
      done: k < reached,
      // «حُوِّل» لا يُرسم خطوةً جارية قبل أن يُقيَّد: لا يُقال للكافل إنّ تحويلاً قادم
      current: k === reached && k !== 1,
      at: k < reached && dates[k] ? shortDate(dates[k]!, locale) : null,
      doc: k === 2 && k < reached,
    }));
  }

  function childHead(s: MySponsorship) {
    const o = s.orphan!;
    const since = s.started_at ?? s.created_at;
    return (
      <>
        <h3 className="text-h3 font-bold text-balance">
          <Name>{o.display_name}</Name>
        </h3>
        <span className="mt-0.5 block text-small text-muted-foreground">
          <time dateTime={moneyMonth(since)}>
            <bdi>{c.since(month(moneyMonth(since)))}</bdi>
          </time>
        </span>
        {/* ما سُجّل إنهاؤه لا يُكتب له مبلغٌ شهريّ: لن يُخصم شهرٌ آخر */}
        {!endingOn(s) && (
          <span className="mt-1 block text-title font-bold tabular-nums">
            <bdi>{formatMoney(s.amount, s.currency, locale)}</bdi>{" "}
            <span className="text-small font-normal text-muted-foreground">
              {c.cadence[s.type]}
            </span>
          </span>
        )}
        <span className="mt-1.5 block">
          <VerificationBadge orphanId={o.id} />
        </span>
      </>
    );
  }

  const Arrow = (
    <ArrowLeft className="size-4 shrink-0 ltr:-scale-x-100" strokeWidth={1.75} aria-hidden="true" />
  );
  const single = Math.min(shown.length, HERO_CHILDREN) === 1;
  const surface =
    "rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.04)] dark:shadow-none";
  const ghost =
    "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border px-4 text-small font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  return (
    <section
      aria-labelledby="children-now"
      data-sample={sample || undefined}
      className={cn("mt-6", className)}
    >
      <h2 id="children-now" className="text-h2 font-bold text-balance">
        {kindCards ? c.titleAll : c.title}
      </h2>
      <p className="mt-1 text-small text-muted-foreground text-pretty">
        {told || rows.length === 0
          ? kindCards
            ? c.leadAll
            : c.lead
          : kindCards
            ? c.leadAllUntold
            : c.leadUntold}
      </p>

      {/* wide screens: the children and their kinds on one side, «سجلّ الأثر» beside them as a
          panel that stays in view; phones and tablets keep the one column and the same order */}
      <div
        data-impact-columns={started.length > 0 || undefined}
        className={cn(
          "mt-4",
          started.length > 0 &&
            "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(20rem,23rem)] lg:items-start lg:gap-6",
        )}
      >
        <div className="min-w-0">
          <ul
            className={cn(
              "grid gap-3",
              !single && "sm:grid-cols-2",
              !single && started.length === 0 && "lg:grid-cols-3",
            )}
            data-single={single || undefined}
          >
            {shown.slice(0, all ? shown.length : HERO_CHILDREN).map((s, i) => {
              const o = s.orphan!;
              return (
                <li
                  key={s.id}
                  className="reveal flex flex-col"
                  style={{ animationDelay: `${i * 60}ms` }}
                >
                  <Link
                    {...journeyLink(s.id, demo)}
                    className={cn(
                      surface,
                      "group flex flex-1 flex-col gap-4 p-4 transition-[transform,border-color] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.99] motion-reduce:transform-none sm:p-5",
                      single && "sm:flex-row sm:items-start sm:gap-5",
                    )}
                  >
                    <span className="flex items-start gap-3 sm:contents">
                      <MuralImage
                        photoUrl={null}
                        displayName={o.display_name}
                        register={registerFor("", fundingPercent(o.monthly_need, o.funded_monthly))}
                        className={cn(
                          "size-16 shrink-0 rounded-xl bg-secondary",
                          single && "sm:size-24",
                        )}
                      />
                      <span className="min-w-0 flex-1 sm:hidden">{childHead(s)}</span>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-3">
                      <span className="max-sm:hidden">{childHead(s)}</span>
                      {loading && s.status === "active" ? (
                        <Skeleton className="h-10 w-full" />
                      ) : (
                        <span
                          data-month-state={arrived(s) ? "delivered" : undefined}
                          className={cn(
                            "flex items-start gap-2 rounded-xl px-3 py-2 text-small text-pretty empty:hidden",
                            arrived(s) ? "bg-shore-thrive/10 font-semibold" : "bg-secondary/60",
                          )}
                        >
                          {pausedOpenly(s) ? (
                            <Suspense fallback={null}>
                              <ChargeStopLine sponsorshipId={s.id} />
                            </Suspense>
                          ) : (
                            <>
                              {arrived(s) && (
                                <CircleCheck
                                  className="mt-0.5 size-4 shrink-0 text-shore-thrive"
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                              )}
                              <span className="min-w-0">{sentence(s)}</span>
                            </>
                          )}
                        </span>
                      )}
                      {s.status === "active" && toldOf(s.id) && (
                        <StepChain
                          label={c.stepsLabel}
                          steps={stepsOf(s)}
                          status={{ done: c.done, notYet: c.notYet, scheduled: c.scheduled }}
                        />
                      )}
                      {!loading &&
                        s.status === "active" &&
                        toldOf(s.id) &&
                        yearOf(s).length > 1 && (
                          <MonthStrip
                            months={yearOf(s)}
                            label={c.strip(
                              yearOf(s).filter((m) => m.reached === 3 && !m.issue).length,
                              yearOf(s).length,
                            )}
                          />
                        )}
                      <span className="mt-auto inline-flex min-h-11 items-center gap-1.5 text-small font-semibold text-primary">
                        <Name>{c.open(o.display_name)}</Name>
                        <span className="transition-transform duration-200 group-hover:-translate-x-0.5 ltr:group-hover:translate-x-0.5 motion-reduce:transform-none">
                          {Arrow}
                        </span>
                      </span>
                    </span>
                  </Link>
                  {below?.(o.id, s.id)}
                </li>
              );
            })}
          </ul>
          {shown.length > HERO_CHILDREN && !all && (
            <p className="mt-2 text-small text-muted-foreground">
              <button
                type="button"
                onClick={() => setAll(true)}
                className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                {c.more(shown.length - HERO_CHILDREN)}
              </button>
            </p>
          )}
          {kindCards && <div className="mt-3">{kindCards}</div>}

          {/* «كوكبة أثرك»: بين بطاقات الأنواع و«سجلّ الأثر» الذي هو بديلها النصّي */}
          {started.length > 0 && !loading && (
            // below the kind cards: the constellation's chunk loads near the viewport (page budget)
            <NearView className="min-h-80">
              <ConstellationSlot
                className="mt-6"
                ledgers={ledgers.flatMap((q) => (q.data?.ledger ? [q.data.ledger] : []))}
                qualification={support?.qualification ?? []}
                inKind={support?.inKind ?? []}
                sample={sample}
                fresh={freshStarIds(rows, loading ? null : before)}
              />
            </NearView>
          )}
        </div>

        {started.length > 0 && (
          <section
            aria-labelledby="impact-record"
            data-impact-record
            className={cn(
              surface,
              "reveal mt-6 p-4 sm:p-5 lg:sticky lg:top-[calc(var(--header-h,0px)+4.5rem)] lg:mt-0 lg:max-h-[calc(100dvh-var(--header-h,0px)-6rem)] lg:overflow-y-auto lg:overscroll-contain",
            )}
            style={{ animationDelay: "120ms" }}
          >
            <h3 id="impact-record" className="text-h3 font-bold">
              {c.latestTitle}
            </h3>
            {filtering && (
              <KindSwitch
                className="mt-3"
                label={c.filter}
                controls="impact-record-list"
                value={filter}
                onChange={setFilter}
                chips={[
                  { key: "all" as KindFilter, label: c.all, count: merged.length },
                  ...IMPACT_KINDS.filter((k) => counts[k] > 0).map((k) => ({
                    key: k as KindFilter,
                    label: c.kind[k],
                    count: counts[k],
                  })),
                ]}
              />
            )}
            <PanelState
              pending={loading}
              failed={failed}
              onRetry={retry}
              empty={record.length === 0}
              emptyTitle={c.latestEmpty}
              shape="rows"
              count={3}
            >
              <p role="status" className="mt-1 text-small text-muted-foreground">
                {!before ? c.firstVisit : freshCount > 0 ? c.freshCount(freshCount) : c.nothingNew}
              </p>
              <div id="impact-record-list" className="mt-3 space-y-4">
                {groups.map((g) => (
                  <div key={g.month}>
                    <h4 className="text-small font-bold text-muted-foreground">
                      <time dateTime={g.month}>
                        <bdi>{month(g.month)}</bdi>
                      </time>
                    </h4>
                    <ol className="mt-1 divide-y divide-border">
                      {g.rows.map((x) =>
                        x.kind === "sponsorship" ? recordItem(x) : supportItem(x),
                      )}
                    </ol>
                  </div>
                ))}
              </div>
              {hiddenKinds.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2" data-record-more>
                  {hiddenKinds.map((k) => (
                    <li key={k}>
                      <button
                        type="button"
                        data-record-more-kind={k}
                        aria-controls="impact-record-list"
                        onClick={() => setFilter(k)}
                        className="min-h-11 rounded-full border border-border px-3 text-small font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {c.showKind(c.kind[k], picked.hidden[k])}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </PanelState>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              {fullId && (
                <Link {...journeyLink(fullId, demo)} className={cn(ghost, "max-sm:w-full")}>
                  {c.full}
                  {Arrow}
                </Link>
              )}
              <Link {...statementLink(demo)} className={cn(ghost, "max-sm:w-full")}>
                {c.statement}
              </Link>
            </div>
          </section>
        )}
      </div>
    </section>
  );

  function kindMark(k: ImpactKind) {
    const Icon = KIND_ICON[k];
    return (
      <span
        data-kind-mark={k}
        className="inline-flex items-center gap-1 rounded-full border border-border px-2 text-caption font-semibold text-muted-foreground"
      >
        <Icon className="size-3 shrink-0" strokeWidth={2} aria-hidden="true" />
        {c.kind[k]}
      </span>
    );
  }

  /** a qualification or in-kind row: its own proof, on the same page (`#pledge-…`) */
  function supportItem(x: SupportRecordRow) {
    const Icon = KIND_ICON[x.kind];
    const text =
      x.kind === "qualification"
        ? [
            c.qStage[x.stage],
            x.planned > 0 && x.stage !== "supervisor" ? c.sessions(x.held, x.planned) : null,
          ]
            .filter(Boolean)
            .join(" · ")
        : x.once && x.reached === 1
          ? c.kPaid
          : c.kState[x.reached];
    return (
      <li key={x.id} data-impact-kind={x.kind}>
        <a
          href={`#pledge-${x.pledgeId}`}
          className="flex min-h-11 items-start gap-3 rounded-lg py-2 transition-colors hover:bg-secondary/50 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <Icon
            className="mt-0.5 size-4 shrink-0 text-primary"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <bdi className="text-small font-semibold">{x.label}</bdi>
              {kindMark(x.kind)}
            </span>
            <span className="block text-caption text-muted-foreground text-pretty">
              {text}
              {x.kind === "in_kind" && x.ref && (
                <>
                  {" · "}
                  {isDemoCode(x.ref) ? (
                    <span className="font-sans">{displayCode(x.ref, locale, "file")}</span>
                  ) : (
                    <span>
                      {c.ref}{" "}
                      <bdi dir="ltr" className="font-mono tabular-nums break-all">
                        {x.ref}
                      </bdi>
                    </span>
                  )}
                </>
              )}
            </span>
          </span>
          <span className="mt-0.5 text-muted-foreground">
            {Arrow}
            <span className="sr-only">{c.proofKind[x.kind]}</span>
          </span>
        </a>
      </li>
    );
  }

  function recordItem(x: RecordRow) {
    const r = x.money;
    const receiptNo = r?.receiptNo ?? r?.receipt;
    const Icon = !r
      ? x.entry === "report"
        ? FileText
        : ImageIcon
      : r.issue
        ? CircleAlert
        : Receipt;
    const inner = (
      <>
        <Icon
          className={cn(
            "mt-0.5 size-4 shrink-0",
            r?.issue ? "text-destructive" : r ? "text-muted-foreground" : "text-primary",
          )}
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <Name className={cn(r ? "text-small font-semibold" : "text-body font-bold")}>
              {x.child}
            </Name>
            {many && kindMark("sponsorship")}
            {r && isFresh(r) && (
              <span
                data-fresh
                title={c.freshHint}
                className="ui-fresh inline-flex items-center gap-1 rounded-full border border-shore-thrive/40 px-2 text-caption font-semibold text-foreground"
              >
                <Check
                  className="size-3 shrink-0 text-shore-thrive"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                {c.fresh}
                <span className="sr-only">: {c.freshHint}</span>
              </span>
            )}
          </span>
          <span
            className={cn(
              "block text-pretty",
              r ? "text-caption text-muted-foreground" : "text-small line-clamp-2",
            )}
          >
            {x.text}
            {receiptNo && (
              <>
                {" · "}
                {isDemoCode(receiptNo) ? (
                  <span data-receipt className="font-sans">
                    {displayCode(receiptNo, locale, "receipt")}
                  </span>
                ) : (
                  <span data-receipt>
                    {c.receipt}{" "}
                    <bdi dir="ltr" className="font-mono tabular-nums break-all">
                      {receiptNo}
                    </bdi>
                  </span>
                )}
              </>
            )}
          </span>
        </span>
        {x.sponsorshipId && (
          <span className="mt-0.5 text-muted-foreground">
            {Arrow}
            <span className="sr-only">{many ? c.proofKind.sponsorship : c.proof}</span>
          </span>
        )}
      </>
    );
    return (
      <li key={x.id} data-latest-kind={x.entry} data-impact-kind="sponsorship">
        {x.sponsorshipId ? (
          <Link
            {...journeyLink(x.sponsorshipId, demo, r ? x.month : undefined)}
            className="flex min-h-11 items-start gap-3 rounded-lg py-2 transition-colors hover:bg-secondary/50 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {inner}
          </Link>
        ) : (
          <div className="flex items-start gap-3 py-2">{inner}</div>
        )}
      </li>
    );
  }
}
