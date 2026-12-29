import heroCss from "@/components/home/home.css?inline";
import { useEffect, useRef, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  GraduationCap,
  HeartHandshake,
  MapPin,
  Package,
  RotateCcw,
  ShieldCheck,
  Shuffle,
} from "lucide-react";

import { CrossingProgress } from "@/components/brand/CrossingProgress";
import { MuralImage, registerFor } from "@/components/brand/MuralImage";
import { LoadFailed } from "@/components/kit/LoadFailed";
import { Name } from "@/components/kit/Name";
import { Skeleton } from "@/components/ui/skeleton";
import { useGivingCopy } from "@/config/giving-tracks";
import {
  AGE_BAND_LABELS,
  type AgeBand,
  type OrphanCardRow,
} from "@/integrations/supabase/types.extra";
import {
  ANY,
  answersOf,
  findMatch,
  MATCH_AGES,
  MATCH_KINDS,
  matchStep,
  type MatchKind,
  type MatchSearch,
  type MatchSource,
  type MatchStep,
  type Widened,
} from "@/lib/child-match";
import { countryName, resolveCountry } from "@/lib/countries";
import { useDemo } from "@/lib/demo-mode";
import { getFocusCountries } from "@/lib/focus-countries.functions";
import { onlyFocus } from "@/lib/focus-filter";
import { formatMoney, fundingPercent, isolate } from "@/lib/format";
import { defineCopy, pluralOf, useCopy, useLocale, type Locale } from "@/lib/locale";
import { getFilterOptions, listOrphanCards } from "@/lib/protection.functions";
import { TRIAL_ENABLED, trialRoute } from "@/lib/trial-gate";
import { trialSlots } from "@/lib/trial-slots";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/match/ChildMatcher", {
  ar: {
    eyebrow: "ثلاثة أسئلة",
    h1: "نرشّح لك طفلاً ينتظر كافلاً",
    lead: "أجب عن ثلاثة أسئلةٍ قصيرة، فنعرض لك بطاقة طفلٍ واحد من الدليل. لا نحفظ إجاباتك، والدليل كلّه مفتوحٌ لك متى شئت.",
    rail: "أين أنت من الأسئلة",
    steps: ["البلد", "العمر", "نوع الدعم"],
    stepOf: (n: number) => `السؤال ${n} من 3`,
    q1: "في أيّ بلدٍ تحبّ أن يكون أثرك؟",
    q1Hint: "البلدان التي فيها ملفّاتٌ منشورة الآن.",
    q1Empty: "لم تصل قائمة البلدان. يمكنك المتابعة بأيّ بلد.",
    anyCountry: "أيّ بلد",
    moreCountries: (n: number) => `بلدانٌ أخرى (${n})`,
    q2: "أيّ عمرٍ تحبّ أن تكفل؟",
    q2Hint: "الدليل يعرض فئةً عمرية لا عمراً بالسنة، حمايةً للطفل.",
    anyAge: "أيّ عمر",
    ages: AGE_BAND_LABELS as Record<string, string>,
    years: "سنة",
    q3: "كيف تحبّ أن تدعم؟",
    q3Hint: "الأبواب الثلاثة متساوية، وتستطيع تغيير اختيارك في صفحة الطفل.",
    back: "السؤال السابق",
    restart: "ابدأ من جديد",
    resultH: "هذا من نرشّحه لك",
    sample: "عيّنة",
    sampleNote: "طفلٌ من عيّنة التجربة باسمٍ مستعار، لا يُخصم شيء.",
    why: "الأطول انتظاراً بين الملفّات التي طابقت إجاباتك.",
    widened: {
      age: (country: string) =>
        `لا ملفّ مفتوحاً بهذا العمر في ${country} الآن، فهذا الأطول انتظاراً في البلد نفسه.`,
      ageAny: () => "لا ملفّ مفتوحاً بهذا العمر الآن، فهذا الأطول انتظاراً في الدليل.",
      country: (country: string) =>
        `لا ملفّ مفتوحاً في ${country} الآن، فهذا الأطول انتظاراً من بلدٍ آخر.`,
      both: () => "لا ملفّ مفتوحاً يطابق إجاباتك الآن، فهذا الأطول انتظاراً في الدليل كلّه.",
    },
    waiting: pluralOf(
      {
        zero: "أُضيف اليوم",
        one: "ينتظر منذ يوم",
        two: "ينتظر منذ يومين",
        few: "ينتظر منذ {0} أيام",
        many: "ينتظر منذ {0} يوماً",
        other: "ينتظر منذ {0} يوم",
      },
      0,
      "ar",
    ),
    remaining: "متبقٍّ شهرياً",
    coverage: (name: string) => `تغطية الاحتياج الشهري لـ${name}`,
    cardNote: "ما تراه بطاقةٌ لا ملفّ: اسمٌ مستعار وبلدٌ وفئةٌ عمرية، بلا صورة.",
    sponsor: (name: string) => `اكفل ${name}`,
    support: (name: string, track: string) => `ادعم ${name}: ${track}`,
    another: "رشّح لي طفلاً آخر",
    counter: (i: number, n: number) => `الترشيح ${i} من ${n}`,
    all: "كلّ المطابقين في الدليل",
    change: "غيّر إجاباتي",
    answers: "إجاباتك",
    noneH: "لا ملفّ مفتوحاً للكفالة الآن",
    noneP:
      "أول الملفات تُنشر بعد أن يوثّقها مكتبٌ للندوة أو شريكٌ ميداني لها وتعتمدها الإدارة. إلى ذلك الحين ادعم مكاناً بعينه الآن.",
    noneSupport: "ادعم مكاناً",
    noneTry: "جرّب الرحلة كاملة",
    directory: "افتح الدليل كلّه",
    searching: "نبحث في الدليل…",
  },
  en: {
    eyebrow: "Three questions",
    h1: "We suggest a child who is waiting for a sponsor",
    lead: "Answer three short questions and we show you one child's card from the directory. Your answers are not stored, and the whole directory stays open to you.",
    rail: "Where you are in the questions",
    steps: ["Country", "Age", "Kind of support"],
    stepOf: (n: number) => `Question ${n} of 3`,
    q1: "Where would you like your gift to land?",
    q1Hint: "Countries that have published files right now.",
    q1Empty: "The country list did not arrive. You can continue with any country.",
    anyCountry: "Any country",
    moreCountries: (n: number) => `More countries (${n})`,
    q2: "What age would you like to sponsor?",
    q2Hint: "The directory shows an age group, not an exact age, to protect the child.",
    anyAge: "Any age",
    ages: {
      under_6: "Under 6",
      age_6_11: "6–11",
      age_12_14: "12–14",
      age_15_17: "15–17",
      age_18_plus: "18+",
      unknown: "Unknown",
    } as Record<string, string>,
    years: "years",
    q3: "How would you like to give?",
    q3Hint: "The three doors are equal, and you can change your choice on the child's page.",
    back: "Previous question",
    restart: "Start over",
    resultH: "This is who we suggest",
    sample: "Sample",
    sampleNote: "A child from the trial sample, under a pseudonym. Nothing is charged.",
    why: "The longest waiting among the files that matched your answers.",
    widened: {
      age: (country: string) =>
        `No open file of this age in ${country} right now, so this is the longest waiting in the same country.`,
      ageAny: () =>
        "No open file of this age right now, so this is the longest waiting in the directory.",
      country: (country: string) =>
        `No open file in ${country} right now, so this is the longest waiting from another country.`,
      both: () =>
        "No open file matches your answers right now, so this is the longest waiting in the whole directory.",
    },
    waiting: pluralOf({
      zero: "Added today",
      one: "Waiting {0} day",
      other: "Waiting {0} days",
    }),
    remaining: "still needed monthly",
    coverage: (name: string) => `Coverage of ${name}'s monthly need`,
    cardNote: "This is a card, not a file: a pseudonym, a country and an age group, no photo.",
    sponsor: (name: string) => `Sponsor ${name}`,
    support: (name: string, track: string) => `Support ${name}: ${track}`,
    another: "Suggest another child",
    counter: (i: number, n: number) => `Suggestion ${i} of ${n}`,
    all: "All matches in the directory",
    change: "Change my answers",
    answers: "Your answers",
    noneH: "No file is open for sponsorship right now",
    noneP:
      "The first files are published once a WAMY office or field partner documents them and the administration approves them. Until then, you can support a place now.",
    noneSupport: "Support a place",
    noneTry: "Try the full journey",
    directory: "Open the whole directory",
    searching: "Searching the directory…",
  },
});

const KIND_ICON: Record<MatchKind, typeof HeartHandshake> = {
  monthly: HeartHandshake,
  qualification: GraduationCap,
  in_kind: Package,
};

const ROUTE = "/orphans/match" as const;
/** ما يُعرض من البلدان قبل الطيّ: صفحةٌ واحدة على الهاتف مع «أيّ بلد». */
const FIRST_COUNTRIES = 11;

/** اسم البلد للقارئ: القيمة قد تكون رمزاً أو اسماً كما في القاعدة. */
function countryLabel(value: string, locale: Locale): string {
  const code = resolveCountry(value);
  return code ? countryName(code, locale) : value;
}

/** المصدر: الدليل الحقيقي، أو عيّنة التجربة في جلسة العرض (تُحمَّل من مدخل التجربة). */
function useMatchSource(): () => Promise<MatchSource> {
  const locale = useLocale();
  const demo = useDemo();
  const list = useServerFn(listOrphanCards);
  const options = useServerFn(getFilterOptions);
  const focusFn = useServerFn(getFocusCountries);
  const loadDemo = trialSlots?.loadMatch;
  return async () => {
    if (demo && loadDemo) return (await loadDemo()).sourceFor(locale);
    // الوضع الحقيقي يعرض الدول الأساسية وحدها، كما يفعل الدليل.
    const focus = await focusFn().catch(() => [] as string[]);
    return {
      sample: false,
      countries: async () =>
        onlyFocus((await options()).countries ?? [], focus, (v) => v).filter(Boolean),
      find: async (f) => {
        const page = await list({
          data: { ...f, funding: "open", sort: "waiting", limit: 24, offset: 0 },
        });
        const rows = onlyFocus(page.rows, focus, (r) => r.country).filter((r) => r.gap > 0);
        return {
          rows,
          total: rows.length < page.rows.length ? rows.length : page.total,
          error: page.error,
        };
      },
    };
  };
}

/**
 * تنسيق هذه الصفحة وحدها، في وسمٍ داخلها لا في الملفّ العامّ، فلا تحمله بوّابات ما بعد الدخول
 * (ميزانية الصفحات الموقَّعة): حبر البطل النبيذي وغسلته من ملفّ الصفحة الأولى نفسه
 * (`hero-deep-ink`، `hero-deep-wash`)، ثم تخطيط بطاقة الطفل على الشاشة العريضة.
 */
const MATCH_CSS =
  heroCss +
  "@media (min-width:48rem){.match-card{display:grid;grid-template-columns:.8fr 1.2fr}" +
  ".match-pic{aspect-ratio:auto;min-height:16rem}}";

export function ChildMatcher({ search }: { search: MatchSearch }) {
  const c = useCopy(COPY);
  const g = useGivingCopy();
  const locale = useLocale();
  const demo = useDemo();
  const step = matchStep(search);
  const getSource = useMatchSource();
  const key = [demo ? "demo" : "live", locale] as const;

  const countries = useQuery({
    queryKey: ["child-match", "countries", ...key],
    queryFn: async () => (await getSource()).countries(),
    staleTime: 5 * 60_000,
  });

  // بعد كلّ جواب يذهب التركيز إلى عنوان الخطوة الجديدة، فيسمعها قارئ الشاشة ولا يضيع المتصفّح بالمفاتيح.
  const headRef = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    headRef.current?.focus({ preventScroll: false });
  }, [step, search.n]);

  const answered: Array<string | null> = [
    search.c ? (search.c === ANY ? c.anyCountry : countryLabel(search.c, locale)) : null,
    search.a ? (search.a === ANY ? c.anyAge : `${c.ages[search.a]} ${c.years}`) : null,
    search.k ? g.tracks[search.k].name : null,
  ];
  const done = step === "result" ? 3 : step - 1;
  // الأوائل بترتيب المصدر (الدول الأساسية في الحقيقي، والمختارة في العيّنة)، والمطويّ أبجدياً.
  const named = (countries.data ?? []).map((value) => ({
    value,
    label: countryLabel(value, locale),
  }));
  const sorted = [
    ...named.slice(0, FIRST_COUNTRIES),
    ...named.slice(FIRST_COUNTRIES).sort((a, b) => a.label.localeCompare(b.label, locale)),
  ];

  return (
    <>
      <style>{MATCH_CSS}</style>
      <section data-tone="deep" className="relative overflow-hidden bg-wine">
        <div aria-hidden="true" className="hero-deep-wash pointer-events-none absolute inset-0" />
        <div className="hero-deep-ink relative mx-auto max-w-3xl px-4 pt-8 pb-20 md:pt-12">
          <p className="eyebrow mo-rise">{c.eyebrow}</p>
          <h1
            className="mo-rise mt-3 text-h1 font-bold text-balance"
            style={{ ["--i" as string]: 1 }}
          >
            {c.h1}
          </h1>
          {/* الشرح للسؤال الأوّل وحده: بعده يقترب السؤال والترشيح من أعلى الشاشة */}
          {step === 1 && (
            <p
              className="mo-rise mt-3 max-w-2xl text-base leading-8 text-pretty text-muted-foreground"
              style={{ ["--i" as string]: 2 }}
            >
              {c.lead}
            </p>
          )}

          {/* سكّة الأسئلة: ثلاث محطّات، وخطٌّ ذهبيّ يمتدّ مع كلّ جواب */}
          <nav aria-label={c.rail} className="mo-rise mt-8" style={{ ["--i" as string]: 3 }}>
            <ol className="relative grid grid-cols-3" data-match-rail>
              <span
                aria-hidden="true"
                className="absolute h-px bg-border"
                style={{ insetInline: "16.66%", top: "1.125rem" }}
              />
              <span
                aria-hidden="true"
                className="absolute h-0.5 rounded-full bg-gold transition-[width] duration-700 motion-reduce:transition-none"
                style={{
                  insetInlineStart: "16.66%",
                  top: "1.0625rem",
                  inlineSize: `${Math.min(done, 2) * 33.33}%`,
                  transitionTimingFunction: "var(--ease-calm)",
                }}
              />
              {c.steps.map((label, i) => {
                const isDone = i < done;
                const current = step !== "result" && i === step - 1;
                const to = stepSearch(search, (i + 1) as 1 | 2 | 3);
                const body = (
                  <>
                    <span
                      className={cn(
                        "relative grid size-9 place-items-center rounded-full border text-sm font-bold tabular-nums transition-colors duration-300",
                        isDone
                          ? "border-gold bg-gold text-wine-ink"
                          : current
                            ? "border-transparent bg-ivory text-wine-ink"
                            : "border-border bg-wine text-muted-foreground",
                      )}
                    >
                      {isDone ? (
                        <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
                      ) : (
                        i + 1
                      )}
                    </span>
                    <span className="mt-2 text-sm font-semibold">{label}</span>
                    <span className="min-h-5 text-caption text-muted-foreground">
                      {answered[i] ?? ""}
                    </span>
                  </>
                );
                return (
                  <li key={label} className="flex flex-col items-center text-center">
                    {isDone ? (
                      <Link
                        to={ROUTE}
                        search={to}
                        resetScroll={false}
                        className="flex min-h-11 flex-col items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-gold"
                      >
                        {body}
                      </Link>
                    ) : (
                      <span
                        className="flex flex-col items-center"
                        {...(current ? { "aria-current": "step" as const } : {})}
                      >
                        {body}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
      </section>

      <div className="relative mx-auto max-w-3xl px-4 pb-16" style={{ marginBlockStart: "-3rem" }}>
        {step === "result" ? (
          <Result
            key={`r-${search.n ?? 0}`}
            search={search}
            getSource={getSource}
            sourceKey={key}
            headRef={headRef}
            answered={answered}
          />
        ) : (
          <QuestionCard
            key={step}
            step={step}
            headRef={headRef}
            title={step === 1 ? c.q1 : step === 2 ? c.q2 : c.q3}
            hint={step === 1 ? c.q1Hint : step === 2 ? c.q2Hint : c.q3Hint}
            count={c.stepOf(step)}
            back={
              step > 1 ? (
                <Link
                  to={ROUTE}
                  search={stepSearch(search, (step - 1) as 1 | 2)}
                  resetScroll={false}
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-primary underline-offset-4 hover:underline"
                >
                  <ArrowRight className="size-4 ltr:-scale-x-100" aria-hidden="true" />
                  {c.back}
                </Link>
              ) : null
            }
          >
            {step === 1 && (
              <>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-match-options>
                  <Option i={0} search={{ c: ANY }} label={c.anyCountry} quiet />
                  {countries.isPending
                    ? [0, 1, 2, 3, 4].map((i) => (
                        <li key={i} aria-hidden="true">
                          <Skeleton className="h-14 w-full rounded-2xl" />
                        </li>
                      ))
                    : sorted
                        .slice(0, FIRST_COUNTRIES)
                        .map((o, i) => (
                          <Option
                            key={o.value}
                            i={i + 1}
                            search={{ c: o.value }}
                            label={o.label}
                            icon={<MapPin className="size-4 text-bridge-ink" aria-hidden="true" />}
                          />
                        ))}
                </ul>
                {/* شبكةٌ واسعة (عيّنة التجربة): الباقي مطويّ، فلا يطول السؤال الأوّل */}
                {sorted.length > FIRST_COUNTRIES && (
                  <details className="group mt-4" data-match-more>
                    <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm font-bold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                      <ChevronDown
                        className="size-4 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                      {c.moreCountries(sorted.length - FIRST_COUNTRIES)}
                    </summary>
                    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {sorted.slice(FIRST_COUNTRIES).map((o) => (
                        <Option key={o.value} i={0} search={{ c: o.value }} label={o.label} />
                      ))}
                    </ul>
                  </details>
                )}
                {countries.isError && (
                  <p role="status" className="mt-4 text-sm leading-7 text-muted-foreground">
                    {c.q1Empty}
                  </p>
                )}
              </>
            )}
            {step === 2 && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-match-options>
                <Option i={0} search={{ ...search, a: ANY }} label={c.anyAge} quiet />
                {MATCH_AGES.map((a: AgeBand, i) => (
                  <Option
                    key={a}
                    i={i + 1}
                    search={{ ...search, a }}
                    label={`${c.ages[a]} ${c.years}`}
                  />
                ))}
              </ul>
            )}
            {step === 3 && (
              <ul className="grid gap-3" data-match-options>
                {MATCH_KINDS.map((k, i) => {
                  const Icon = KIND_ICON[k];
                  return (
                    <Option
                      key={k}
                      i={i}
                      search={{ ...search, k }}
                      label={g.tracks[k].name}
                      text={g.tracks[k].promise}
                      icon={
                        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary">
                          <Icon
                            className="size-5 text-primary"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        </span>
                      }
                    />
                  );
                })}
              </ul>
            )}
          </QuestionCard>
        )}
      </div>
    </>
  );
}

/** الرجوع إلى سؤال: تبقى إجابات ما قبله وتُمحى إجابته وما بعده. */
function stepSearch(s: MatchSearch, step: 1 | 2 | 3): MatchSearch {
  if (step === 1) return {};
  if (step === 2) return { ...(s.c ? { c: s.c } : {}) };
  return { ...(s.c ? { c: s.c } : {}), ...(s.a ? { a: s.a } : {}) };
}

/** الترشيح التالي: رقمه في الرابط، والأوّل بلا رقم. */
function nextSearch(s: MatchSearch, n: number): MatchSearch {
  const { n: _old, ...rest } = s;
  return n > 0 ? { ...rest, n } : rest;
}

function QuestionCard({
  step,
  title,
  hint,
  count,
  back,
  headRef,
  children,
}: {
  step: MatchStep;
  title: string;
  hint: string;
  count: string;
  back: ReactNode;
  headRef: React.RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby="match-q"
      data-match-step={step}
      className="mo-rise rounded-3xl border border-border bg-card p-5 shadow-soft md:p-8"
    >
      <p className="text-sm font-semibold text-bridge-ink tabular-nums">{count}</p>
      <h2
        id="match-q"
        ref={headRef}
        tabIndex={-1}
        className="mt-1 text-h2 font-bold text-balance outline-none"
      >
        {title}
      </h2>
      <p className="mt-2 text-sm leading-7 text-pretty text-muted-foreground">{hint}</p>
      <div className="mt-6">{children}</div>
      {back && <div className="mt-6 border-t border-border pt-3">{back}</div>}
    </section>
  );
}

/** جوابٌ واحد: رابطٌ يكتب الإجابة في العنوان، فيعمل زرّ الرجوع ويعمل بلا سكربت. */
function Option({
  i,
  search,
  label,
  text,
  icon,
  quiet = false,
}: {
  i: number;
  search: MatchSearch;
  label: string;
  text?: string;
  icon?: ReactNode;
  quiet?: boolean;
}) {
  return (
    <li className="mo-rise" style={{ ["--i" as string]: i, ["--mo-delay" as string]: "80ms" }}>
      <Link
        to={ROUTE}
        search={search}
        resetScroll={false}
        className={cn(
          "group flex h-full min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-start outline-none transition-[color,background-color,box-shadow,translate,scale] duration-200 hover:border-primary/60 hover:shadow-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.97] motion-reduce:transition-none",
          quiet ? "border-dashed border-border bg-secondary/40" : "border-border bg-background",
        )}
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold">{label}</span>
          {text && (
            <span className="mt-1 block text-sm leading-7 text-pretty text-muted-foreground">
              {text}
            </span>
          )}
        </span>
        <ArrowLeft
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:-translate-x-1 group-hover:text-foreground motion-reduce:transition-none ltr:-scale-x-100 ltr:group-hover:translate-x-1"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

function Result({
  search,
  getSource,
  sourceKey,
  headRef,
  answered,
}: {
  search: MatchSearch;
  getSource: () => Promise<MatchSource>;
  sourceKey: readonly [string, string];
  headRef: React.RefObject<HTMLHeadingElement | null>;
  answered: Array<string | null>;
}) {
  const c = useCopy(COPY);
  const g = useGivingCopy();
  const locale = useLocale();
  const demo = useDemo();
  const queryClient = useQueryClient();
  const answers = answersOf(search)!;
  const n = search.n ?? 0;
  const queryKey = ["child-match", "find", ...sourceKey, search.c, search.a, search.k, n];
  const { data, isPending, isError, isFetching } = useQuery({
    queryKey,
    queryFn: async () => {
      const source = await getSource();
      return { result: await findMatch(source, answers, n), sample: source.sample };
    },
    staleTime: 60_000,
  });

  const chips = (
    <div className="flex flex-wrap items-center gap-2" data-match-answers>
      <span className="text-sm font-semibold text-muted-foreground">{c.answers}</span>
      {answered.map(
        (a, i) =>
          a && (
            <Link
              key={i}
              to={ROUTE}
              search={stepSearch(search, (i + 1) as 1 | 2 | 3)}
              resetScroll={false}
              className="inline-flex min-h-11 items-center rounded-full border border-border bg-background px-4 text-sm font-semibold outline-none hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring"
            >
              {a}
            </Link>
          ),
      )}
      <Link
        to={ROUTE}
        search={{}}
        resetScroll={false}
        className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-bold text-primary underline-offset-4 hover:underline"
      >
        <RotateCcw className="size-4" aria-hidden="true" />
        {c.restart}
      </Link>
    </div>
  );

  const shell = (body: ReactNode) => (
    <section
      aria-labelledby="match-result"
      className="mo-rise rounded-3xl border border-border bg-card p-5 shadow-soft md:p-8"
      data-match-result={data?.result.state ?? (isError ? "failed" : "pending")}
    >
      <h2
        id="match-result"
        ref={headRef}
        tabIndex={-1}
        className="text-h2 font-bold text-balance outline-none"
      >
        {data?.result.state === "none" ? c.noneH : c.resultH}
      </h2>
      {body}
      <div className="mt-6 border-t border-border pt-4">{chips}</div>
    </section>
  );

  if (isPending) {
    return shell(
      <div className="mt-5" role="status">
        <span className="sr-only">{c.searching}</span>
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="mt-4 h-6 w-2/3" />
        <Skeleton className="mt-3 h-11 w-full rounded-xl" />
      </div>,
    );
  }
  if (isError || data.result.state === "failed") {
    return shell(
      <LoadFailed
        className="mt-5"
        busy={isFetching}
        onRetry={() => void queryClient.invalidateQueries({ queryKey })}
      />,
    );
  }
  if (data.result.state === "none") {
    return shell(
      <>
        <p className="mt-3 max-w-2xl text-base leading-8 text-pretty text-muted-foreground">
          {c.noneP}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            to="/support"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            {c.noneSupport}
          </Link>
          {TRIAL_ENABLED && (
            <Link
              to={trialRoute("/try")}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-5 text-sm font-bold hover:bg-secondary"
            >
              {c.noneTry}
            </Link>
          )}
        </div>
      </>,
    );
  }

  const { child, total, index, widened } = data.result;
  const sample = data.sample;
  const asked = search.c && search.c !== ANY ? countryLabel(search.c, locale) : "";
  const note =
    widened === "none"
      ? c.why
      : widened === "age" && !asked
        ? c.widened.ageAny()
        : c.widened[widened](asked);
  const track = g.tracks[answers.kind].name;
  const name = isolate(child.display_name);
  const percent = fundingPercent(child.monthly_need, child.funded_monthly);
  const place = child.country ? countryLabel(child.country, locale) : null;
  const act =
    "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-bold text-primary-foreground outline-none transition-[background-color,scale] duration-200 hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.97] motion-reduce:transition-none";
  const actLabel = (
    <>
      {answers.kind === "monthly" ? c.sponsor(name) : c.support(name, track)}
      <ArrowLeft className="size-4 ltr:-scale-x-100" aria-hidden="true" />
    </>
  );

  return shell(
    <>
      <p className="mt-2 flex items-start gap-2 text-sm leading-7 text-pretty text-muted-foreground">
        <ShieldCheck className="mt-1 size-4 shrink-0 text-shore-thrive" aria-hidden="true" />
        <span data-match-why={widened}>{note}</span>
      </p>

      <article
        data-match-child
        className="match-card mo-settle mt-5 overflow-hidden rounded-2xl border border-border bg-background"
      >
        {/* لا صورة: النائب الهوياتيّ وحده، كما في بطاقة الدليل */}
        <div className="match-pic relative aspect-[16/7] bg-secondary">
          <MuralImage
            photoUrl={null}
            displayName={child.display_name}
            register={registerFor(child.status, percent)}
            className="absolute inset-0 size-full"
          />
          {sample && (
            <span className="absolute start-3 top-3 rounded-full bg-background/95 px-3 py-1 text-caption font-bold text-foreground shadow-soft">
              {c.sample}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-4 p-5 md:p-6">
          <div>
            <h3 className="text-h3 font-bold">
              <Name>{child.display_name}</Name>
            </h3>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {place && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  {place}
                </span>
              )}
              {child.age_band !== "unknown" && (
                <span>
                  {c.ages[child.age_band]} {c.years}
                </span>
              )}
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="size-3.5" aria-hidden="true" />
                {c.waiting(child.waiting_days)}
              </span>
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-bold">
                <span className="text-h3 tabular-nums">
                  {formatMoney(child.gap, child.currency, locale)}
                </span>
                <span className="font-normal text-muted-foreground"> {c.remaining}</span>
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">{percent}%</span>
            </div>
            <CrossingProgress percent={percent} label={c.coverage(name)} />
          </div>
          {demo ? (
            <Link
              to={trialRoute(`/try/${encodeURIComponent(child.id)}`)}
              className={act}
              data-match-act
            >
              {actLabel}
            </Link>
          ) : answers.kind === "monthly" ? (
            <Link
              to="/orphans/$orphanId"
              params={{ orphanId: child.id }}
              hash="sponsor-form"
              className={act}
              data-match-act
            >
              {actLabel}
            </Link>
          ) : (
            <Link
              to="/support"
              search={{
                orphan: child.id,
                name: child.display_name,
                kind: answers.kind,
                ...(child.gap > 0 ? { gap: child.gap, cur: child.currency } : {}),
              }}
              className={act}
              data-match-act
            >
              {actLabel}
            </Link>
          )}
          <p className="text-caption leading-6 text-muted-foreground">
            {sample ? c.sampleNote : c.cardNote}
          </p>
        </div>
      </article>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
        {total > 1 && (
          <>
            <Link
              to={ROUTE}
              search={nextSearch(search, (index + 1) % Math.min(total, 24))}
              resetScroll={false}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-bold outline-none transition-[background-color,scale] duration-200 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97] motion-reduce:transition-none"
              data-match-another
            >
              <Shuffle className="size-4" aria-hidden="true" />
              {c.another}
            </Link>
            <span className="text-sm tabular-nums text-muted-foreground">
              {c.counter(index + 1, Math.min(total, 24))}
            </span>
          </>
        )}
        <Link
          to="/orphans"
          search={
            demo
              ? {}
              : {
                  funding: "open" as const,
                  ...(widened === "none" || widened === "age"
                    ? answers.country
                      ? { country: answers.country }
                      : {}
                    : {}),
                  ...(widened === "none" && answers.ageBand ? { age: answers.ageBand } : {}),
                }
          }
          className="inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
        >
          {c.all}
        </Link>
      </div>
    </>,
  );
}
