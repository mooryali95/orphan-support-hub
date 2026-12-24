import { OwnerEndorsementBand } from "@/components/brand/OwnerMoments";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import {
  compactOver,
  searchMatch,
  searchOneOf,
  searchPositive,
  searchString,
  searchUuid,
} from "@/lib/search-params";
import { Check, Loader2 } from "lucide-react";
import { AuthDialog } from "@/components/auth/AuthDialog";
import { KeptReceipt } from "@/components/support/KeptReceipt";
import { SupportPicks } from "@/components/support/SupportPicks";
import { PayCurrencyChoice } from "@/components/sponsorship/PayCurrency";
import { payableOptions } from "@/lib/currency";
import { getCheckoutOptions } from "@/lib/payment-routing.functions";
import { routesStateOf } from "@/lib/support-routes-state";
import { formatMoney } from "@/lib/format";
import type { GiftRelation } from "@/lib/gift-dedication";
import { DedicationLine } from "@/components/support/DedicationLine";
import { DedicationSlot } from "@/components/support/DedicationSlot";
import { PledgeReceipt } from "@/components/support/PledgeReceipt";
import { SupporterModeGate } from "@/components/SupporterModeGate";
import { DEFAULT_LAYER } from "@/components/map/layers";
import { defaultIndividualAmount, gapOfTarget, individualPresets } from "@/lib/support-amounts";

import { SiteFooter } from "@/components/SiteFooter";
import { MobileSponsorCta } from "@/components/mobile/MobileSponsorCta";
import { SiteHeader } from "@/components/SiteHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { TRIAL_ENABLED } from "@/lib/trial-gate";
import {
  createPledge,
  getSupportCatalog,
  KIND_INFO,
  TARGET_INFO,
  type SupportKind,
  type TargetType,
} from "@/lib/support.functions";
import { pageTitle } from "@/config/brand";
import { copyOf, defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import { refusalText } from "@/lib/refusal-text";
import { OfferingNote } from "@/components/kit/OfferingNote";
import { WorldMap, type MapSelection } from "@/components/map/WorldMap";
import { geoQuery } from "@/lib/geo";
import { useMapStats } from "@/components/map/useMapStats";
import { normalize, resolveCountry } from "@/lib/countries";
import { CelebrateMark } from "@/components/kit/Celebrate";
import { SupportSheet } from "@/components/support/SupportSheet";
import { MapHallSwitch } from "@/components/support/MapHallSwitch";
import { useDemo } from "@/lib/demo-mode";
import { trialSlots } from "@/lib/trial-slots";

type SupportSearch = {
  orphan?: string | undefined;
  name?: string | undefined;
  kind?: "qualification" | "in_kind" | undefined;
  c?: string | undefined;
  r?: string | undefined;
  gap?: number | undefined;
  cur?: string | undefined;
};

const search = (raw: Record<string, unknown>): SupportSearch =>
  compactOver(raw, {
    orphan: searchUuid(raw["orphan"]),
    name: searchString(raw["name"], 120),
    kind: searchOneOf(raw["kind"], ["qualification", "in_kind"] as const),
    // موضع الخريطة: الدولة (رمز) والمنطقة (كما في القاعدة).
    c: searchMatch(raw["c"], /^[A-Z]{2}$/),
    r: searchString(raw["r"], 120),
    // فجوة الطفل بعملته (من ملفّه) — منها يُقترح المبلغ.
    gap: searchPositive(raw["gap"], 1_000_000),
    cur: searchMatch(raw["cur"], /^[A-Z]{3}$/),
  });

export const Route = createFileRoute("/support")({
  validateSearch: search,
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(copyOf(COPY_HEAD, l).section, false, l) },
        { name: "description", content: copyOf(COPY_HEAD, l).description },
        { property: "og:title", content: pageTitle(copyOf(COPY_HEAD, l).section, false, l) },
        { property: "og:description", content: copyOf(COPY_HEAD, l).description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: SupportPage,
});

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/support.head", {
  ar: {
    section: "اختر أثرك",
    description: "اختر نوع العطاء وجهته: طفلٌ بعينه، أو مجموعة، أو منطقة، أو دولة، أو مؤسسة.",
  },
  en: {
    section: "Choose your impact",
    description:
      "Choose the kind of support and where it goes: a child, a group, a region, a country, or an organization.",
  },
});

const COPY = defineCopy("routes/support", {
  ar: {
    ...COPY_HEAD.ar,
    steps: ["من تدعم", "المبلغ", "التأكيد"],
    summary: "ملخّص دعمك",
    sumKind: "النوع",
    sumTarget: "إلى",
    sumAmount: "المبلغ",
    sumEmpty: "اختر نوع الدعم لتبدأ.",
    sumPending: "لم يُحدَّد بعد",
    realNote:
      "دعمٌ حقيقي: يُسجَّل باسمك ويصل إلى طفلٍ حقيقي. للتجربة دون التزام افتح «جرّب المنصّة».",
    realNoteLive: "دعمٌ حقيقي: يُسجَّل باسمك ويصل إلى طفلٍ حقيقي.",
    kinds: KIND_INFO,
    targets: TARGET_INFO,
    children: (n: number) => `${n} طفل`,
    pledged: "سُجّل دعمك، وتجده في «أثري». لم يُفتح التحصيل بعد. عُد إلى هذه الصفحة لاحقًا.",
    pledgedOpen: "سُجّل دعمك تعهّداً، ولم يُخصم منك شيء. تجده في «أثري».",
    pledgedUnknown: "سُجّل دعمك، وتجده في «أثري».",
    failed: "تعذّر التسجيل.",
    mapTitle: "أين تريد أن تدعم؟",
    mapText: "اختر دولةً على الخريطة، أو من «قائمة»، ثم حدّد نوع الدعم ومبلغه في بطاقتها.",
    supportRegion: "ادعم هذه المنطقة",
    supportCountry: "ادعم هذه الدولة",
    h1: "اختر أثرك",
    lead: "ثلاث خطوات: إلى من، ثم نوع العطاء ومبلغه، ثم التأكيد. ويتغيّر أيّ اختيارٍ متى شئت قبل التأكيد.",
    stepsLabel: "الخطوات",
    preparingA: "لم يُفتح الدعم بعد. عُد إلى هذه الصفحة لاحقًا، ويمكنك في الأثناء تصفّح",
    unavailableA: "تعذّر تحميل مسار الدعم الآن. يمكنك في الأثناء تصفّح",
    directory: "دليل الأيتام",
    thanks: "شكراً لك",
    s1: "نوع الدعم",
    s2: "إلى من يذهب؟",
    s3: "الاختيار",
    s4: "المبلغ",
    country: "الدولة",
    chosenChild: "الطفل المختار:",
    fromDirectory: "من الدليل",
    pickChildA: "اختر الطفل من",
    pickChildB: "، ثم اضغط «ادعم» في ملفّه.",
    noOptions: "لا خيارات متاحة هنا بعد.",
    otherAmount: "مبلغ آخر",
    fromGap: (g: string) => `الحاجة الشهرية غير المغطّاة هنا ${g}. اختر ما يناسبك:`,
    rest: "سدّ المتبقّي",
    note: "ملاحظة (اختياري)",
    confirm: (a: string) => `سجّل دعمي بمبلغ ${a}`,
    signIn: "سجّل الدخول لإتمام الدعم",
    signInHint: "تبقى هنا؛ بعد الدخول يُسجَّل دعمك بالمبلغ نفسه.",
    pledgeNote: "يُسجَّل الآن تعهّداً، ولا يُخصم شيء حتى يُفتح التحصيل الإلكتروني.",
    toImpact: "إلى أثري",
    another: "اكفل يتيمًا",
  },
  en: {
    ...COPY_HEAD.en,
    steps: ["Who you support", "Amount", "Confirmation"],
    summary: "Your support",
    sumKind: "Kind",
    sumTarget: "To",
    sumAmount: "Amount",
    sumEmpty: "Choose a kind of support to begin.",
    sumPending: "Not chosen yet",
    realNote:
      'Real support: recorded in your name and reaching a real child. To explore without commitment, open "Try the platform".',
    realNoteLive: "Real support: recorded in your name and reaching a real child.",
    kinds: {
      qualification: {
        label: "Building capability",
        text: "Fund the qualification journey: sessions, follow-up, and trait measurement before and after.",
      },
      in_kind: {
        label: "In-kind support",
        text: "School bags, clothing, food, devices… delivered and documented with photos and reports.",
      },
    } as typeof KIND_INFO,
    targets: {
      orphan: { label: "A child", text: "Choose a specific child from the directory." },
      group: { label: "A group", text: "The children of one group, with their supervisor." },
      region: { label: "A region", text: "Everyone in a region within the country." },
      country: { label: "A country", text: "Wherever the need is greatest in the country." },
      institution: {
        label: "An organization",
        text: "A center, office or school… working with the children.",
      },
    } as typeof TARGET_INFO,
    children: pluralOf({ one: "{0} child", other: "{0} children" }),
    pledged:
      "Your support is recorded. Find it in “My impact”. Payments are not open yet. Please come back to this page later.",
    pledgedOpen:
      "Your support is recorded as a pledge, and nothing was charged. Find it in “My impact”.",
    pledgedUnknown: "Your support is recorded. Find it in “My impact”.",
    failed: "It couldn't be recorded.",
    mapTitle: "Where would you like to support?",
    mapText:
      "Choose a country on the map, or from “List”, then pick the kind of support and the amount on its card.",
    supportRegion: "Support this region",
    supportCountry: "Support this country",
    h1: "Choose your impact",
    lead: "Three steps: who you support, the amount, then confirmation. Change any choice before you confirm.",
    stepsLabel: "Steps",
    preparingA:
      "Support is not open yet. Please come back to this page later. Meanwhile, you can browse the",
    unavailableA: "The support flow could not load right now. Meanwhile, you can browse the",
    directory: "children's directory",
    thanks: "Thank you",
    s1: "Kind of support",
    s2: "Who is it for?",
    s3: "Your choice",
    s4: "Amount",
    country: "Country",
    chosenChild: "Selected child:",
    fromDirectory: "from the directory",
    pickChildA: "Choose the child from the",
    pickChildB: ", then press “Support” on their page.",
    noOptions: "No options available here yet.",
    otherAmount: "Other amount",
    fromGap: (g: string) => `The uncovered monthly need here is ${g}. Pick what suits you:`,
    rest: "Cover the remaining need",
    note: "Note (optional)",
    confirm: (a: string) => `Record my support of ${a}`,
    signIn: "Sign in to complete your support",
    signInHint: "You stay here; after signing in, your support is recorded with the same amount.",
    pledgeNote:
      "This is recorded as a pledge for now; nothing is charged until online payment collection opens.",
    toImpact: "To my impact",
    another: "Sponsor a child",
  },
});

// الوضع التجريبي: الصفحة نفسها بخريطتها وورقتها، ومصدرها كتالوج التجربة — لا قراءة من القاعدة
// ولا كتابة فيها. في قطعتها، فلا تدخل حزمة الصفحة الحقيقية.
// تأتي من التجربة إن وُجدت (`@/lib/trial-slots`)؛ وبعد حذفها لا جلسة عرض، فالصفحة الحقيقية.
const loadDemoMap = trialSlots?.loadSupportMap;
const DemoSupportMap = loadDemoMap ? lazy(loadDemoMap) : null;

function SupportPage() {
  const demo = useDemo();
  const { c, r, kind, orphan } = Route.useSearch();
  // a named child keeps its own form: the trial map never replaces the subject the visitor chose
  if (!demo || !DemoSupportMap || orphan) return <RealSupportPage />;
  return (
    <div className="min-h-dvh bg-background">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 outline-none">
        <Suspense fallback={null}>
          <DemoSupportMap country={c} region={r} kind={kind} />
        </Suspense>
      </main>
    </div>
  );
}

function RealSupportPage() {
  const {
    orphan,
    name,
    kind: presetKind,
    c: mapCountry,
    r: mapRegion,
    gap: orphanGap,
    cur: orphanCur,
  } = Route.useSearch();
  const navigate = Route.useNavigate();
  // من وصل ومكانه مختارٌ في الرابط يجد بطاقته أوّل ما يرى، والأطفال بعدها. يُقرأ عند الوصول
  // وحده: الاختيار من الخريطة لا يحرّك ما فوقها.
  const [placed] = useState(() => !!mapCountry);
  const t = useCopy(COPY);
  const locale = useLocale();
  // «ادعم في دقيقتين»: يُقاس من فتح المسار حتى التسجيل.
  const openedAt = useRef<number>(Date.now());
  const { stats, demo, status } = useMapStats();
  const formRef = useRef<HTMLDivElement>(null);
  const { user } = useAuth();
  const fetchCatalog = useServerFn(getSupportCatalog);
  const submit = useServerFn(createPledge);
  const { data, isPending } = useQuery({
    queryKey: ["support-catalog"],
    queryFn: () => fetchCatalog(),
  });
  const queryClient = useQueryClient();
  // «أعد المحاولة» حين تتعذّر قراءة الدول: الجغرافيا والكتالوج معاً
  const retryCountries = () => {
    void queryClient.refetchQueries({ queryKey: geoQuery.queryKey });
    void queryClient.refetchQueries({ queryKey: ["support-catalog"] });
  };
  // «لم يُفتح التحصيل بعد» only when no published payment route exists; nothing says we will tell them
  const fetchRoutes = useServerFn(getCheckoutOptions);
  const routesQuery = useQuery({
    queryKey: ["support-routes-open"],
    queryFn: () =>
      fetchRoutes({ data: { amount: 0, currency: "USD", recurring: false, audience: "account" } }),
    staleTime: 5 * 60_000,
  });
  const routes = routesStateOf(routesQuery.data, routesQuery.isError);

  const [kind, setKind] = useState<SupportKind | null>(presetKind ?? null);
  const [targetType, setTargetType] = useState<TargetType | null>(orphan ? "orphan" : null);
  const [country, setCountry] = useState<string>("");
  const [target, setTarget] = useState<string>(orphan ?? "");
  const [amount, setAmount] = useState<number>(() => defaultIndividualAmount(null));
  const [note, setNote] = useState("");
  const [dedication, setDedication] = useState<GiftRelation | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    text: string;
    id?: string;
    at?: Date;
    /** ما حُفظ من «عمّن هذا العطاء؟»، أو أنّه اختير ولم يُحفظ */
    dedication?: GiftRelation | "lost" | null;
  } | null>(null);

  const catalog = data?.catalog ?? null;
  const supportable = useMemo(
    () => new Set((catalog?.countries ?? []).map((c) => c.code)),
    [catalog],
  );
  const activeCountry = country || catalog?.countries[0]?.code || "";

  /** فجوة الهدف بعملته: الطفل من رابطه، والدولة أو المنطقة من مصدر الجغرافيا. */
  const gapOf = useMemo(
    () =>
      gapOfTarget({
        targetType,
        target,
        country: activeCountry,
        stats,
        orphanGap,
        orphanCurrency: orphanCur,
      }),
    [targetType, target, activeCountry, stats, orphanGap, orphanCur],
  );
  // عملة التعهّد: عملة الفجوة (أو عملة تشغيل الدولة) افتراضاً، والعملة الموحّدة
  // بجانبها. التعهّد يُسجَّل بالعملة المختارة كما كُتب مبلغه، بلا تحويل. دولة
  // الطفل لا تُعرف من رابطه، فله عملة ملفّه والموحّدة.
  const payList = useMemo(
    () => payableOptions(targetType === "orphan" ? null : activeCountry, gapOf?.currency),
    [targetType, activeCountry, gapOf?.currency],
  );
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  const currency =
    payList.find((o) => o.currency === chosenCurrency)?.currency ?? payList[0]!.currency;
  // مبالغ فرد (UX-11): 25/50/100 و«سدّ المتبقّي» حين تُعرف الفجوة.
  // «سدّ المتبقّي» بعملة الفجوة وحدها: لا يُعرض رقمها بعملةٍ أخرى بلا تحويل.
  const suggested = individualPresets(gapOf)
    .filter((p) => p.kind !== "rest" || currency === gapOf?.currency)
    .map((p) => ({
      key: `${p.kind}:${p.value}`,
      label: p.kind === "rest" ? t.rest : formatMoney(p.value, currency, locale),
      sub: p.kind === "rest" ? formatMoney(p.value, currency, locale) : null,
      value: p.value,
    }));
  // حين تُعرف الفجوة يبدأ المبلغ بـ50 — أو بالمتبقّي إن كان أقلّ.
  useEffect(() => {
    if (gapOf) setAmount(defaultIndividualAmount(gapOf));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gapOf?.gap, gapOf?.currency]);

  const options = useMemo(() => {
    if (!catalog || !targetType) return [];
    switch (targetType) {
      case "group":
        return catalog.groups
          .filter((g) => g.country === activeCountry)
          .map((g) => ({
            value: g.id,
            label: g.name,
            hint: [g.region, g.children == null ? null : t.children(g.children)]
              .filter(Boolean)
              .join(" · "),
          }));
      case "region":
        return catalog.regions
          .filter((r) => r.country === activeCountry)
          .map((r) => ({ value: r.name, label: r.name, hint: "" }));
      case "institution":
        return catalog.institutions
          .filter((i) => i.country === activeCountry)
          .map((i) => ({
            value: i.id,
            label: i.name,
            hint: [i.kind, i.region].filter(Boolean).join(" · "),
          }));
      case "country":
        return catalog.countries.map((c) => ({ value: c.code, label: c.name, hint: "" }));
      default:
        return [];
    }
  }, [catalog, targetType, activeCountry, t]);

  // ثلاث مراحل ظاهرة: «من تدعم» (النوع والهدف والاختيار)، ثم المبلغ، ثم التأكيد.
  const stage = result?.ok ? 2 : kind && targetType && target ? 1 : 0;

  const targetLabel = !targetType
    ? null
    : targetType === "orphan"
      ? orphan
        ? (name ?? t.fromDirectory)
        : null
      : targetType === "country"
        ? (catalog?.countries.find((c) => c.code === target)?.name ?? null)
        : (options.find((o) => o.value === target)?.label ?? null);
  const summaryRows: Array<[string, string]> = kind
    ? [
        [t.sumKind, t.kinds[kind].label],
        [t.sumTarget, targetLabel ?? t.sumPending],
        [t.sumAmount, target ? formatMoney(amount, currency, locale) : t.sumPending],
      ]
    : [];

  /** ما اختير على الخريطة يصير هدف الدعم: الدولة، ثم المنطقة إن وُجدت في الكتالوج. */
  function applyPlace(code: string | null, region: string | null) {
    if (!catalog || !code) return;
    const c = catalog.countries.find((x) => x.code === code || resolveCountry(x.name) === code);
    if (!c) return;
    setCountry(c.code);
    const match = region
      ? catalog.regions.find((x) => x.country === c.code && normalize(x.name) === normalize(region))
      : undefined;
    if (match) {
      setTargetType("region");
      setTarget(match.name);
    } else {
      setTargetType("country");
      setTarget(c.code);
    }
  }

  // القادم من بطاقة الخريطة في الصفحة الأولى يجد المكان مختاراً.
  useEffect(() => {
    if (!targetType && !orphan) applyPlace(mapCountry ?? null, mapRegion ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog]);

  // الدولة في الرابط؛ والمنطقة على الخريطة محلّية (معرّفها جغرافيّ، لا قيمة القاعدة).
  const [regionId, setRegionId] = useState<string | null>(null);
  const selection: MapSelection = { country: mapCountry ?? null, region: regionId };
  const onSelect = (sel: MapSelection) => {
    setRegionId(sel.region);
    if ((sel.country ?? undefined) === mapCountry) return;
    void navigate({
      search: (prev) => {
        const next: Record<string, unknown> = { ...prev };
        delete next["c"];
        delete next["r"];
        if (sel.country) next["c"] = sel.country;
        return next as typeof prev;
      },
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  };

  async function confirm() {
    if (!kind || !targetType || !target) return;
    setBusy(true);
    try {
      const res = await submit({
        data: {
          kind,
          targetType,
          target,
          amount,
          // الطفل دولتُه من ملفّه، لا من القائمة
          country: (targetType !== "orphan" && activeCountry) || undefined,
          note: note || undefined,
          currency,
          elapsed: Math.min(86_400, Math.round((Date.now() - openedAt.current) / 1000)),
          ...(dedication ? { dedication } : {}),
        },
      });
      setResult(
        res.ok
          ? {
              ok: true,
              text:
                routes === "open"
                  ? t.pledgedOpen
                  : routes === "closed"
                    ? t.pledged
                    : t.pledgedUnknown,
              id: res.id ?? undefined,
              at: new Date(),
              dedication: dedication && ((res.dedication ?? null) || "lost"),
            }
          : { ok: false, text: (await refusalText(res, locale)) ?? t.failed },
      );
    } catch {
      setResult({ ok: false, text: t.failed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-background">
      <SiteHeader />
      <KeptReceipt />
      {!orphan && !placed && <SupportPicks />}
      {!orphan && (
        // وجهة «تخطّي إلى المحتوى» وعنوان الصفحة لقارئ الشاشة: الخريطة هي المحتوى هنا.
        <main id="main" tabIndex={-1} className="scroll-mt-16 outline-none">
          <h1 className="sr-only">{t.h1}</h1>
          <div id="support-map" className="relative scroll-mt-16">
            {/* منظران لمكانٍ واحد: الخريطة هنا، والقاعة ثلاثية الأبعاد على الدولة ونوع العطاء نفسيهما */}
            <MapHallSwitch
              className="absolute start-1/2 top-3 z-20 -translate-x-1/2 rtl:translate-x-1/2"
              country={selection.country}
              kind={presetKind}
            />
            <WorldMap
              stats={stats}
              demo={demo}
              status={status}
              selection={selection}
              onSelect={onSelect}
              layer={
                stats && Object.values(stats).some((s) => s.gap != null) ? "gap" : DEFAULT_LAYER
              }
              cardCompact
              supportable={supportable}
              onRetry={retryCountries}
              listFirstOnPhone
              topControl
              className="h-[calc(100dvh-4rem)]"
              intro={{
                title: t.mapTitle,
                text: t.mapText,
              }}
              // الدعم كلّه داخل بطاقة المكان: الهدف والنوع والمبلغ والتأكيد.
              action={(ctx) => (
                <SupportSheet
                  ctx={ctx}
                  catalog={catalog}
                  stats={stats}
                  signedIn={!!user}
                  presetKind={presetKind}
                  openedAt={openedAt.current}
                  routes={routes}
                />
              )}
            />
          </div>
          {/* ما تقدّمه المنصّة يظهر قبل الدخول وقبل تحميل البيانات، لا بعدهما. */}
          <div className="mx-auto max-w-3xl px-4 py-8">
            <OfferingNote />
          </div>
        </main>
      )}
      {!orphan && placed && <SupportPicks afterMap />}
      {!orphan && <OwnerEndorsementBand />}
      {orphan && (
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto max-w-3xl scroll-mt-20 px-4 py-12 md:py-16"
          ref={formRef}
        >
          <h1 className="text-display font-bold">{t.h1}</h1>
          <p className="mt-3 text-base leading-8 text-muted-foreground">{t.lead}</p>
          <OfferingNote className="mt-6" />
          <p
            role="note"
            className="mt-4 flex items-start gap-2 rounded-xl border border-shore-thrive/40 bg-shore-thrive/10 px-4 py-3 text-sm leading-7"
          >
            <span
              className="mt-2.5 size-2 shrink-0 rounded-full bg-shore-thrive"
              aria-hidden="true"
            />
            {TRIAL_ENABLED ? t.realNote : t.realNoteLive}
          </p>
          <OwnerEndorsementBand className="mt-6 rounded-xl border" />

          <ol className="mt-10 flex items-start" aria-label={t.stepsLabel}>
            {t.steps.map((label, i) => (
              <li
                key={label}
                aria-current={i === stage ? "step" : undefined}
                className="relative flex flex-1 flex-col items-center gap-2 text-center"
              >
                {i > 0 && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-[1.125rem] end-1/2 h-0.5 w-full -translate-y-1/2",
                      i <= stage ? "bg-bridge" : "bg-border",
                    )}
                  />
                )}
                <span
                  className={cn(
                    "relative z-10 grid size-9 place-items-center rounded-full border-2 text-sm font-bold tabular-nums transition-colors",
                    i < stage && "border-bridge bg-bridge text-white",
                    i === stage && "border-primary bg-primary text-primary-foreground",
                    i > stage && "border-border bg-background text-muted-foreground",
                  )}
                >
                  {i < stage ? <Check className="size-4" aria-hidden="true" /> : i + 1}
                </span>
                <span
                  className={cn(
                    "text-xs font-bold sm:text-sm",
                    i === stage ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {label}
                </span>
              </li>
            ))}
          </ol>

          {isPending ? (
            // هيكل الخطوة بأبعادها (UI-17): لا دوّارة وسط فراغ.
            <div className="mt-8 space-y-3" aria-hidden="true">
              <Skeleton className="h-6 w-40" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-24 rounded-2xl" />
                <Skeleton className="h-24 rounded-2xl" />
              </div>
            </div>
          ) : !catalog ? (
            <p className="mt-8 rounded-xl border border-border bg-secondary/40 p-5 text-sm">
              {routes === "closed" ? t.preparingA : t.unavailableA}{" "}
              <Link to="/orphans" className="underline">
                {t.directory}
              </Link>
              .
            </p>
          ) : result?.ok ? (
            <div className="mt-8 rounded-3xl bg-card p-8 text-center shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_12px_32px_-12px_rgb(0_0_0/0.15)]">
              <CelebrateMark />
              <p
                role="status"
                className="celebrate-text mt-6 font-serif text-2xl font-bold text-primary"
              >
                {t.thanks}
              </p>
              <p className="celebrate-text mx-auto mt-2 max-w-sm text-sm leading-7 text-muted-foreground">
                {result.text}
              </p>
              <DedicationLine relation={result.dedication} className="celebrate-text mt-1" />
              <PledgeReceipt
                rows={summaryRows}
                id={result.id}
                at={result.at}
                className="celebrate-text mx-auto mt-6 max-w-sm"
              />
              <p className="celebrate-text mx-auto mt-3 max-w-sm text-xs leading-6 text-muted-foreground">
                {t.pledgeNote}
              </p>
              <div className="celebrate-text mt-6 flex flex-wrap justify-center gap-3">
                <Button asChild size="lg">
                  <Link to="/dashboard">{t.toImpact}</Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <Link to="/orphans">{t.another}</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start lg:gap-8">
              <div className="space-y-8">
                <Section title={t.s1}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(Object.keys(KIND_INFO) as SupportKind[]).map((k) => (
                      <Choice
                        key={k}
                        selected={kind === k}
                        onClick={() => setKind(k)}
                        title={t.kinds[k].label}
                        text={t.kinds[k].text}
                      />
                    ))}
                  </div>
                </Section>

                {kind && (
                  <Section title={t.s2}>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {(Object.keys(TARGET_INFO) as TargetType[]).map((tt) => (
                        <Choice
                          key={tt}
                          selected={targetType === tt}
                          onClick={() => {
                            setTargetType(tt);
                            setTarget(tt === "orphan" ? (orphan ?? "") : "");
                          }}
                          title={t.targets[tt].label}
                          text={t.targets[tt].text}
                        />
                      ))}
                    </div>
                  </Section>
                )}

                {kind && targetType && (
                  <Section title={t.s3}>
                    {targetType !== "country" &&
                      targetType !== "orphan" &&
                      catalog.countries.length > 1 && (
                        <div className="mb-4 max-w-xs">
                          <Label htmlFor="sp-country">{t.country}</Label>
                          <select
                            id="sp-country"
                            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                            value={activeCountry}
                            onChange={(e) => {
                              setCountry(e.target.value);
                              setTarget("");
                            }}
                          >
                            {catalog.countries.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                    {targetType === "orphan" ? (
                      orphan ? (
                        <p className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
                          {t.chosenChild} <strong>{name ?? t.fromDirectory}</strong>
                        </p>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          {t.pickChildA}{" "}
                          <Link to="/orphans" className="font-semibold text-primary underline">
                            {t.directory}
                          </Link>
                          {t.pickChildB}
                        </p>
                      )
                    ) : options.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{t.noOptions}</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {options.map((o) => (
                          <Choice
                            key={o.value}
                            selected={target === o.value}
                            onClick={() => setTarget(o.value)}
                            title={o.label}
                            text={o.hint}
                          />
                        ))}
                      </div>
                    )}
                  </Section>
                )}

                {kind && targetType && target && (
                  <Section title={t.s4}>
                    {gapOf && (
                      <p className="mb-3 text-sm text-muted-foreground">
                        {t.fromGap(formatMoney(gapOf.gap, gapOf.currency, locale))}
                      </p>
                    )}
                    {/* تبديل العملة لا يمسّ المبلغ: الرقم يبقى كما اختاره الداعم */}
                    <PayCurrencyChoice
                      options={payList}
                      value={currency}
                      onChange={setChosenCurrency}
                      className="mb-4 max-w-md"
                    />
                    <div className="flex flex-wrap gap-2">
                      {suggested.map((a) => (
                        <Button
                          key={a.key}
                          type="button"
                          className="tabular-nums"
                          aria-pressed={amount === a.value}
                          variant={amount === a.value ? "default" : "outline"}
                          onClick={() => setAmount(a.value)}
                        >
                          {a.label}
                          {a.sub && <span className="opacity-80">{a.sub}</span>}
                        </Button>
                      ))}
                      <Input
                        aria-label={t.otherAmount}
                        type="number"
                        min={1}
                        className="w-28"
                        value={amount}
                        onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))}
                      />
                    </div>
                    <div className="mt-4">
                      <Label htmlFor="sp-note">{t.note}</Label>
                      <Textarea
                        id="sp-note"
                        rows={2}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </div>
                    <DedicationSlot
                      value={dedication}
                      onChange={setDedication}
                      className="mt-4 max-w-md"
                    />
                    <div className="mt-6">
                      <SupporterModeGate>
                        {user ? (
                          <Button size="lg" disabled={busy} onClick={confirm}>
                            {busy && <Loader2 className="size-4 animate-spin" />}
                            {t.confirm(formatMoney(amount, currency, locale))}
                          </Button>
                        ) : (
                          <AuthDialog
                            title={t.signIn}
                            hint={t.signInHint}
                            // after signing in the support is recorded as promised, with no second click
                            onDone={() => void confirm()}
                            trigger={(open) => (
                              <Button size="lg" onClick={open}>
                                {t.signIn}
                              </Button>
                            )}
                          />
                        )}
                      </SupporterModeGate>
                      <p className="mt-2 text-xs text-muted-foreground">{t.pledgeNote}</p>
                      {result && !result.ok && (
                        <p role="alert" className="mt-3 text-sm text-destructive">
                          {result.text}
                        </p>
                      )}
                    </div>
                  </Section>
                )}
              </div>
              <aside
                aria-label={t.summary}
                className="border-border bg-card mt-8 rounded-2xl border p-5 lg:sticky lg:top-24 lg:mt-0"
              >
                <div className="brand-rule mb-4 h-[3px] w-10 rounded-full" aria-hidden="true" />
                <h2 className="font-bold">{t.summary}</h2>
                {summaryRows.length === 0 ? (
                  <p className="text-muted-foreground mt-3 text-sm leading-7">{t.sumEmpty}</p>
                ) : (
                  <dl className="mt-3 divide-y divide-border text-sm">
                    {summaryRows.map(([k, v]) => (
                      <div key={k} className="flex items-baseline justify-between gap-3 py-2.5">
                        <dt className="text-muted-foreground shrink-0">{k}</dt>
                        <dd className="min-w-0 truncate text-end font-bold">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                <p className="text-muted-foreground mt-4 text-xs leading-6">{t.pledgeNote}</p>
              </aside>
            </div>
          )}
        </main>
      )}
      {/* على الخريطة يختفي الزرّ متى فُتحت بطاقة مكانٍ تحمل ورقة الدعم */}
      {!orphan && <MobileSponsorCta hidden={selection.country !== null} />}
      <SiteFooter />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Choice({
  selected,
  onClick,
  title,
  text,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  text?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "rounded-xl border p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected
          ? "border-primary bg-primary/5"
          : "border-border bg-background hover:border-primary/60",
      )}
    >
      <span className="flex items-center justify-between gap-2 font-semibold">
        {title}
        {selected && <Check className="size-4 text-primary" />}
      </span>
      {text && <span className="mt-1 block text-sm text-muted-foreground">{text}</span>}
    </button>
  );
}
