import { createLazyFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Scale } from "lucide-react";
import { useMemo, useState } from "react";

import type { BandFigure } from "@/components/kit/RoleBand";
import { TryRoleHeader } from "@/components/try/TryRoleHeader";
import { WAMY_PRESENCE } from "@/data/wamy-presence";
import { sampleRows } from "@/lib/admin-console-sample";
import type { OrphanRecord } from "@/lib/admin-console.functions";
import { countryName } from "@/lib/countries";
import { formatMoney } from "@/lib/format";
import { jumpTo } from "@/lib/jump-to";
import { loadCycle, trialChild } from "@/lib/try-cycle";
import { defineCopy, useCopy, useLocale, type Locale } from "@/lib/locale";
import {
  loadGifts,
  localTryChild,
  TRY_CHILDREN,
  TRY_CYCLE,
  TRY_WORLD_CHILDREN,
  TRY_WORLD_EXTRA,
  tryChild,
} from "@/lib/try-demo";
import { loadVisits, useTrialValue } from "@/lib/try-role-state";
import { loadPledges } from "@/lib/try-support";
import { verificationLevel } from "@/lib/verification";
import { cn } from "@/lib/utils";

export const Route = createLazyFileRoute("/try/decider")({ component: TryDecider });

const COPY = defineCopy("routes/try.decider", {
  ar: {
    who: { supporter: "الكافل", donor: "الداعم", supervisor: "المشرف" },
    sponsoredMonthly: (name: string, amount: number) => `كفل ${name} بـ ${amount} شهرياً`,
    sponsoredOnce: (name: string, amount: number) => `كفل ${name} بـ ${amount} مرّة واحدة`,
    pledgedInKind: (amount: number, cur: string) => `تعهّد بدعمٍ عيني ${amount} ${cur} شهرياً`,
    pledgedTraining: (amount: number, cur: string) => `تعهّد بتأهيل ${amount} ${cur} شهرياً`,
    visitedGood: (name: string) => `زار ${name}: بخير`,
    visitedFollow: (name: string) => `زار ${name}: يحتاج متابعة`,
    aChild: "طفلاً",
    kids: (n: string) => `طفلاً في ${n} دولة`,
    coverage: "من الحاجة الشهرية مغطّاة",
    waiting: "طفلاً ينتظر كافلاً",
    verified: "ملفّات أتمّت خمسة فحوصٍ محاكاة",
    next: "القرار القادم",
    nextLead: "أين يذهب الدعم القادم؟ هذه الدول الأوسع فجوةً شهرياً.",
    gapOf: "فجوة شهرية",
    totalGap: (m: string) => `الفجوة في الشبكة كلّها ${m} شهرياً.`,
    waitingIn: (n: string, p: number) => `بلا كافل: ${n}، والتغطية ⁨${p}%⁩`,
    waitingHint: "أطول الأطفال انتظاراً أوّلاً في الدليل.",
    open: (co: string) => `افتح ${co} على لوحة الانتظار`,
    sort: "ترتيب الدول",
    byGap: "الأوسع فجوة",
    byKids: "الأكثر أطفالاً",
    role: "صاحب القرار",
    title: "صورة الشبكة",
    lead: "القرار أمامك: أين يذهب الدعم القادم؟ ابدأ بالدولة ذات الفجوة الأكبر. أرقامٌ قليلة تقول أين الشبكة اليوم وأين الفجوة. وكلّ ما فعلته بالأدوار الأخرى في هذه الجلسة، كفالةٌ أو تعهّدٌ أو اعتمادٌ أو زيارة، يحرّك الأرقام ويظهر في سجلّ النشاط.",
    real: "الأرقام من قاعدة البيانات نفسها، بلا إدخالٍ يدوي",
    countries: "التغطية في الدول",
    bar: (p: number, n: string) => `${p}% من ${n} طفلاً`,
    scenarios: "السيناريوهات والقرارات كاملةً",
    activity: "نشاط هذه الجلسة",
    empty: "لا نشاط بعد. ادخل بدور الجهة أو الكافل، ثم عد هنا لترى أثره.",
  },
  en: {
    who: { supporter: "Supporter", donor: "Supporter", supervisor: "Supervisor" },
    sponsoredMonthly: (name: string, amount: number) => `sponsored ${name} with ${amount} a month`,
    sponsoredOnce: (name: string, amount: number) => `sponsored ${name} with ${amount} once`,
    pledgedInKind: (amount: number, cur: string) =>
      `pledged ${amount} ${cur} a month for in-kind support`,
    pledgedTraining: (amount: number, cur: string) =>
      `pledged ${amount} ${cur} a month for training`,
    visitedGood: (name: string) => `visited ${name}: doing well`,
    visitedFollow: (name: string) => `visited ${name}: needs follow-up`,
    aChild: "a child",
    kids: (n: string) => `children in ${n} countries`,
    coverage: "of monthly need covered",
    waiting: "children waiting for a sponsor",
    verified: "of files through five simulated checks",
    next: "The next decision",
    nextLead: "Where does the next support go? These countries have the widest monthly gap.",
    gapOf: "Monthly gap",
    totalGap: (m: string) => `The gap across the network is ${m} a month.`,
    waitingIn: (n: string, p: number) => `No sponsor yet: ${n}. Covered: ${p}%`,
    waitingHint: "The longest-waiting children come first in the directory.",
    open: (co: string) => `Open ${co} on the waiting board`,
    sort: "Order of countries",
    byGap: "Widest gap",
    byKids: "Most children",
    role: "Decision-maker",
    title: "The network at a glance",
    lead: "Your decision: where does the next support go? Start with the country with the widest gap. A few figures that say where the network stands and where the gap is. Everything you did in the other roles this session (a sponsorship, a pledge, an approval or a visit) moves the figures and shows in the activity log.",
    real: "the figures come from the same database, with no manual entry",
    countries: "Coverage by country",
    bar: (p: number, n: string) => `${p}% of ${n} children`,
    scenarios: "Full scenarios and decisions",
    activity: "This session's activity",
    empty:
      "No activity yet. Enter as the organization or the supporter, then come back to see the effect.",
  },
});
type Copy = (typeof COPY)["ar"];

/**
 * الدول التي للندوة فيها حضورٌ مؤكَّد (مكتبٌ أو عملٌ ميداني، عدا المقرّ): عيّنة القاعة تغطّي العالم كلّه، وصاحب
 * القرار لا يقرّر في دولةٍ لا يعمل فيها أحد. ودولة طفلٍ كُفل في هذه الجلسة تدخل الصورة دائماً.
 */
const WORKING = new Set(
  WAMY_PRESENCE.filter((c) => c.code !== "SA" && c.presence.status !== "unconfirmed").map(
    (c) => c.code,
  ),
);

const numIn = (locale: string) => (v: number) =>
  Math.round(v).toLocaleString(locale, { numberingSystem: "latn" });
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const timeIn = (locale: string) => (iso: string) =>
  new Date(iso).toLocaleTimeString(locale, { numberingSystem: "latn", timeStyle: "short" });

type Activity = { at: string; who: string; what: string };

/** كلّ ما حدث في جلسة العرض، من كلّ الأدوار، في خطٍّ زمنيٍّ واحد */
function loadActivity(t: Copy, locale: Locale): Activity[] {
  const name = (id: string) => {
    const k = trialChild(id);
    return k ? localTryChild(k, locale).name : t.aChild;
  };
  const out: Activity[] = loadCycle().log.map((l) => ({ ...l }));
  for (const g of loadGifts())
    out.push({
      at: g.at,
      who: t.who.supporter,
      what: (g.cadence === "monthly" ? t.sponsoredMonthly : t.sponsoredOnce)(
        name(g.childId),
        g.amount,
      ),
    });
  for (const p of loadPledges())
    out.push({
      at: p.at,
      who: t.who.donor,
      what: (p.kind === "in_kind" ? t.pledgedInKind : t.pledgedTraining)(p.amount, p.currency),
    });
  for (const v of loadVisits())
    out.push({
      at: v.at,
      who: t.who.supervisor,
      what: (v.state === "good" ? t.visitedGood : t.visitedFollow)(name(v.childId)),
    });
  // سجلّ الدورة يكرّر الكفالة: يكفي سطر الكافل
  return out
    .filter((a, i, all) => all.findIndex((b) => b.at === a.at && b.what === a.what) === i)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 12);
}

/**
 * واجهة صاحب القرار في العرض: صورة الشبكة في أرقامٍ قليلة — الأطفال والتغطية والتوثيق
 * والدول — وما فعلته الأدوار الأخرى في هذه الجلسة يحرّك الأرقام أمامه.
 */
function TryDecider() {
  const gifts = useTrialValue(loadGifts, []);
  // طفل الدورة يُقرأ من الجلسة بعد التحميل، فيطابق رسمُ الخادم رسمَ المتصفّح
  const cycle = useTrialValue(() => [...TRY_CYCLE], [] as typeof TRY_CYCLE);
  const t = useCopy(COPY);
  const locale = useLocale();
  const n = numIn(locale);
  const time = timeIn(locale);
  const activity = useTrialValue<Activity[]>(
    () => loadActivity(t, locale),
    [],
    ["try-access-change"],
  );

  const m = useMemo(() => {
    const touched = new Set([...cycle.map((k) => k.id), ...gifts.map((g) => g.childId)]);
    const all = [...cycle, ...TRY_CHILDREN, ...TRY_WORLD_CHILDREN, ...TRY_WORLD_EXTRA];
    const scope = new Set([
      ...WORKING,
      ...[...all.filter((k) => touched.has(k.id)), ...TRY_CHILDREN].map((k) => k.co),
    ]);
    const kids = all.filter((k) => scope.has(k.co));
    const extra = new Map<string, number>();
    for (const g of gifts)
      if (g.cadence === "monthly") extra.set(g.childId, (extra.get(g.childId) ?? 0) + g.amount);
    const funded = (k: (typeof kids)[number]) =>
      Math.min(k.need, k.funded + (extra.get(k.id) ?? 0));
    const need = kids.reduce((a, k) => a + k.need, 0);
    const got = kids.reduce((a, k) => a + funded(k), 0);
    const byCo = new Map<string, { kids: number; need: number; got: number; waiting: number }>();
    for (const k of kids) {
      const r = byCo.get(k.co) ?? { kids: 0, need: 0, got: 0, waiting: 0 };
      r.kids += 1;
      r.need += k.need;
      r.got += funded(k);
      if (funded(k) === 0) r.waiting += 1;
      byCo.set(k.co, r);
    }
    const orphans = sampleRows("orphans") as OrphanRecord[];
    return {
      kids: kids.length,
      waiting: kids.filter((k) => funded(k) === 0).length,
      coverage: pct(got, need),
      gap: need - got,
      countries: byCo.size,
      verified: pct(
        orphans.filter((o) => verificationLevel(o.verification) === "full").length,
        orphans.length,
      ),
      byGap: [...byCo.entries()].sort((a, b) => b[1].need - b[1].got - (a[1].need - a[1].got)),
      byKids: [...byCo.entries()].sort((a, b) => b[1].kids - a[1].kids),
    };
  }, [gifts, cycle]);

  const [order, setOrder] = useState<"gap" | "kids">("gap");
  const euro = (v: number) => formatMoney(Math.round(v), "EUR", locale);
  const figures: BandFigure[] = [
    {
      label: t.waiting,
      value: n(m.waiting),
      dot: "bg-gold",
      onClick: () => jumpTo("dec-next"),
    },
    { label: t.coverage, value: `${m.coverage}%`, onClick: () => jumpTo("dec-countries") },
    { label: t.kids(n(m.countries)), value: n(m.kids), onClick: () => jumpTo("dec-countries") },
    { label: t.verified, value: `${m.verified}%` },
  ];

  return (
    <div>
      <TryRoleHeader
        role={t.role}
        title={t.title}
        lead={t.lead}
        real={t.real}
        icon={<Scale />}
        figures={figures}
      />

      <section
        aria-labelledby="dec-next"
        className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-soft"
      >
        <h2 id="dec-next" className="scroll-mt-32 text-lg font-bold">
          {t.next}
        </h2>
        <p className="mt-1 text-sm leading-7 text-muted-foreground">
          {t.nextLead} {t.totalGap(euro(m.gap))}
        </p>
        <ol className="mt-4 grid gap-3 md:grid-cols-3">
          {m.byGap.slice(0, 3).map(([co, r], i) => {
            const name = countryName(co, locale);
            return (
              <li key={co}>
                <Link
                  to="/try/board"
                  search={{ c: co }}
                  aria-label={`${name}: ${t.gapOf} ${euro(r.need - r.got)}. ${t.open(name)}`}
                  className={cn(
                    "mo-lift flex h-full flex-col rounded-2xl border p-4 focus-visible:outline-2 focus-visible:outline-ring",
                    i === 0 ? "border-primary bg-primary/5" : "border-border",
                  )}
                >
                  <span className="font-bold">{name}</span>
                  <span className="mt-2 text-h2 font-bold tabular-nums">
                    <bdi>{euro(r.need - r.got)}</bdi>
                  </span>
                  <span className="text-xs text-muted-foreground">{t.gapOf}</span>
                  <span className="mt-2 text-sm leading-7">
                    {t.waitingIn(n(r.waiting), pct(r.got, r.need))}
                  </span>
                  <span className="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-bold text-primary">
                    {t.open(name)}
                    <ArrowLeft className="size-4 shrink-0 ltr:-scale-x-100" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">{t.waitingHint}</p>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="dec-countries"
          className="rounded-2xl border border-border bg-card p-5 shadow-soft"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="dec-countries" className="scroll-mt-32 text-lg font-bold">
              {t.countries}
            </h2>
            <div
              role="group"
              aria-label={t.sort}
              className="flex rounded-md border border-input p-1 text-sm"
            >
              {(["gap", "kids"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={order === k}
                  onClick={() => setOrder(k)}
                  className={cn(
                    "min-h-11 rounded px-3",
                    order === k && "bg-primary text-primary-foreground",
                  )}
                >
                  {k === "gap" ? t.byGap : t.byKids}
                </button>
              ))}
            </div>
          </div>
          <ul className="mt-4 space-y-3">
            {(order === "gap" ? m.byGap : m.byKids).slice(0, 8).map(([co, r]) => {
              const p = pct(r.got, r.need);
              return (
                <li key={co} className="flex items-center gap-3 text-sm">
                  <span className="w-28 shrink-0 font-bold text-balance sm:w-36">
                    {countryName(co, locale)}
                  </span>
                  <span
                    className="h-2.5 flex-1 overflow-hidden rounded-full bg-secondary"
                    role="img"
                    aria-label={t.bar(p, n(r.kids))}
                  >
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${p}%` }}
                    />
                  </span>
                  <span className="w-9 text-end text-xs text-muted-foreground tabular-nums">
                    {p}%
                  </span>
                  {/* ما رُتّبت به القائمة يُقرأ في السطر نفسه */}
                  <span className="w-14 text-end text-xs font-semibold tabular-nums">
                    <bdi>{order === "gap" ? euro(r.need - r.got) : n(r.kids)}</bdi>
                  </span>
                </li>
              );
            })}
          </ul>
          <Link
            to="/vision/decision"
            className="mt-5 inline-flex min-h-11 items-center gap-1 text-sm font-bold text-primary underline-offset-4 hover:underline"
          >
            {t.scenarios}
            <ArrowLeft className="size-4 ltr:-scale-x-100" aria-hidden="true" />
          </Link>
        </section>

        <section
          aria-labelledby="dec-activity"
          className="self-start rounded-2xl border border-border bg-card p-5 shadow-soft"
        >
          <h2 id="dec-activity" className="text-lg font-bold">
            {t.activity}
          </h2>
          {activity.length === 0 ? (
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{t.empty}</p>
          ) : (
            <ol className="mt-3 space-y-2.5">
              {activity.map((a) => (
                <li key={a.at + a.what} className="flex gap-3 text-sm">
                  <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
                    {time(a.at)}
                  </span>
                  <span className="min-w-0">
                    <span className="font-bold">{a.who}</span> {a.what}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
