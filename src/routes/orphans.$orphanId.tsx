import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  Building2,
  ChevronDown,
  Clock,
  GraduationCap,
  Loader2,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VerificationBadge } from "@/components/orphans/VerificationBadge";
import { usePublicVerification } from "@/components/orphans/public-verification";
import { getChildSupportOpen } from "@/lib/public-verification.functions";
import { SimilarReadyChildren } from "@/components/orphans/SimilarReadyChildren";
import { SIMILAR_READY_ID, useSimilarReady } from "@/components/orphans/similar-ready";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { CrossingProgress } from "@/components/brand/CrossingProgress";
import { MuralImage, registerFor } from "@/components/brand/MuralImage";
import { getPlatformStats, getPublicOrphan } from "@/lib/orphans.functions";
import { getOrphanQualification } from "@/lib/qualification.functions";
import { QualificationPanel } from "@/components/qualification/QualificationPanel";
import {
  createSponsorship,
  getPayOptions,
  type SuggestedOrphan,
} from "@/lib/sponsorships.functions";
import type { PayChoice } from "@/components/payments/PayRoutePanel";
import { startCheckout } from "@/lib/payments.functions";
import { getSponsorshipAmount } from "@/lib/sponsorship-amounts.functions";
import { amountVerdict, suggestedAmount } from "@/lib/sponsorship-amounts";
import { AuthDialog } from "@/components/auth/AuthDialog";
import { DedicationSlot } from "@/components/support/DedicationSlot";
import { GuestChildMonthly } from "@/components/support/GuestChildMonthly";
import { SupporterModeGate } from "@/components/SupporterModeGate";
import { ExcessSuggestion } from "@/components/ExcessSuggestion";
import { SurplusBadge } from "@/components/brand/SurplusBadge";
import { getFundingState } from "@/lib/sponsorships.functions";
import { useAuth } from "@/hooks/useAuth";
import { formatMoney, fundingPercent, NEED_CATEGORY_LABELS, isolate } from "@/lib/format";
import { AGE_BAND_LABELS } from "@/integrations/supabase/types.extra";
import { AccessGate } from "@/components/protection/AccessGate";
import { getOrphanViewAuthed } from "@/lib/protection.functions";
import { OrphanProfilePanel } from "@/components/profile/OrphanProfilePanel";
import { OrphanUnavailable } from "@/components/orphan/OrphanUnavailable";
import { withTimeout } from "@/lib/fetch-timeout";
import { ScopedSections } from "@/components/orphan/ScopedSections";
import { TrustSignals } from "@/components/orphan/TrustSignals";
import { ChildPublicHeader, SponsorCtaPanel } from "@/components/orphan/ChildPublicSections";
import { KIND_INFO, type SupportKind } from "@/lib/support.functions";
import { cn } from "@/lib/utils";
import { ABOVE_TAB_BAR } from "@/lib/mobile-tabs";
import { brandFor, pageTitle } from "@/config/brand";
import { CHILD_PAGE_ROBOTS } from "@/lib/security-headers";
import { copyOf, defineCopy, placeLabel, useCopy, useLocale } from "@/lib/locale";
import { refusalText } from "@/lib/refusal-text";
import type { GiftRelation } from "@/lib/gift-dedication";
import { clearDraft, loadDraft, saveDraft } from "@/lib/sponsor-draft";
import { trialSlots } from "@/lib/trial-slots";
import { countryName, resolveCountry } from "@/lib/countries";
import { assertOrphanId } from "@/lib/orphan-id";
import {
  amountAfterSwitch,
  canPayIn,
  needOnly,
  presetKeyOf,
  presetsIn,
  quoteFor,
} from "@/lib/pay-options";
import {
  FxNote,
  PayCurrencyChoice,
  sheetPayCurrency,
  usePayerCurrency,
  withPayerCurrency,
} from "@/components/sponsorship/PayCurrency";
import { Name } from "@/components/kit/Name";
import { usePrivateFile } from "@/hooks/usePrivateFile";
import { CHILD_PHOTO_BUCKET } from "@/lib/child-photo";
import { ChildTrackTabs } from "@/components/support/ChildTrackTabs";
import { FollowButton } from "@/components/support/Follow";
import { focusFirst } from "@/lib/focus-first";
import { OfferNote, offerNote, useChildOffer } from "@/components/sponsorship/ChildOffer";

/** من التجربة إن وُجدت (`@/lib/trial-slots`) */
const ProposalOffer = trialSlots?.ProposalOffer;

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/orphans.orphanId.head", {
  ar: {
    unavailable: "ملفّ غير متاح",
    sponsorOf: (n: string) => `كفالة ${n}`,
    shareTitle: "ملفّ كفالة",
  },
  en: {
    unavailable: "File unavailable",
    sponsorOf: (n: string) => `Sponsor ${n}`,
    shareTitle: "A sponsorship file",
  },
});

const COPY = defineCopy("routes/orphans.orphanId", {
  ar: {
    ...COPY_HEAD.ar,
    kinds: KIND_INFO as Record<SupportKind, { label: string; text: string }>,
    badAmount: "الرجاء إدخال مبلغ صحيح (5 فأكثر)",
    createFailed: "تعذّر إنشاء الكفالة",
    verifying:
      "هذا الملف قيد التحقق الآن، فلا يستقبل كفالةً جديدة حتى تكتمل مراجعته. يمكنك متابعته أو اختيار طفلٍ آخر.",
    created: "تم تسجيل طلب الكفالة، أكمل الدفع من لوحتك",
    unexpected: "حدث خطأ غير متوقع",
    back: "→ العودة إلى الدليل",
    fileNo: (c: string) => `ملفّ رقم ${c}`,
    full: "اكتملت الكفالة",
    female: "أنثى",
    male: "ذكر",
    years: "سنة",
    ages: AGE_BAND_LABELS as Record<string, string>,
    needsH: "تفاصيل الاحتياج الشهري",
    needCats: NEED_CATEGORY_LABELS,
    org: (country: string) => `جهةٌ ميدانية معتمدة في ${country}`,
    monthlyNeed: "الاحتياج الشهري",
    covered: "اكتملت تغطية الاحتياج الشهري",
    coveredPct: (p: number, rest: string) => `تمّت تغطية ${p}%، والمتبقي ${rest}`,
    paidNow: (rest: string) => `جزءٌ من الحاجة يُدفع الآن، والمتبقي ${rest}`,
    amount: (c: string) => `مبلغ الكفالة الشهري (${c})`,
    amountOnce: (c: string) => `المبلغ مرّةً واحدة (${c})`,
    fullRest: "المتبقّي كاملاً",
    publishedAmount: (a: string) => `مبلغ الكفالة الشهرية المعتمد لطفلٍ في هذه الدولة: ${a}.`,
    usePublished: "استعمل المبلغ المعتمد",
    fixedAmount: (a: string) =>
      `مبلغ الكفالة الشهرية لطفلٍ في هذه الدولة ثابتٌ اعتمدته الإدارة: ${a}، لا أكثر ولا أقلّ. وتستطيع دعم بلده بأيّ مبلغٍ مرّةً واحدة.`,
    aboveFixed: (a: string) => `الكفالة الشهرية لهذا الطفل بالمبلغ المعتمد نفسه (${a}) لا غيره.`,
    belowPublished: (a: string) =>
      `الكفالة الشهرية لهذا الطفل لا تقلّ عن المبلغ المعتمد لدولته (${a}).`,
    currencyUnpublished: (c: string) =>
      `لم يُعتمد مبلغ الكفالة بعملة ${c} لهذه الدولة. اختر عملة المبلغ المعتمد.`,
    message: "رسالة مع الكفالة (اختياري)",
    messagePh: "كلمة تشجيعية: تراجعها الجهة الميدانية قبل أن تصل",
    anonymous: "أرغب أن تكون كفالتي دون ذكر اسمي",
    start: "ابدأ الكفالة",
    startOnce: "ادعم الآن",
    proof: (n: number, total: number) =>
      `كُفل ${n} من ${total} طفلاً معتمداً عبر المنصّة حتى اليوم.`,
    signIn: "سجّل الدخول للكفالة",
    signInOptional: "لك حساب؟ ادخل لتتابع كفالتك في «أثري»",
    guestGeneral: "أو ادعم هذا المكان الآن بلا حساب",
    signInHint: "تبقى هنا؛ بعد الدخول تُسجَّل كفالتك بالمبلغ نفسه وتنتقل إلى الدفع.",
    toPayment: "تُسجَّل كفالتك وتنتقل إلى الدفع…",
    payLater: "سُجّلت كفالتك؛ أكمل الدفع من «أثري» متى شئت.",
    cadence: "نوع العطاء",
    monthly: "شهرياً",
    once: "مرّة واحدة",
    moreOptions: "مرّة واحدة، أو رسالة، أو بلا اسم",
    impactFull: (name: string) => `يُكمل حاجة ${name} الشهرية كاملةً`,
    impactPart: (pct: number, name: string) => `يغطّي ${pct}% من حاجة ${name} الشهرية`,
    impactOnce: (name: string) => `عطاءٌ لمرّة واحدة لـ${name}، وتجد إيصاله في «أثري»`,
    restored: "استعدنا ما اخترته قبل الدخول: المبلغ ورسالتك.",
    activates:
      "الكفالة تبدأ بعد تأكيد الدفع، ويمكنك إنهاؤها متى شئت من لوحتك فتنتهي بعد آخر شهرٍ مدفوع.",
    continueTo: (k: string, n: string) => `تابع: ${k} لـ${n}`,
    follow: "تتابعه من «أثري»: ما يُسجَّل من تجهيزه وتسليمه يظهر هناك.",
    remainingMonthly: "المتبقّي شهرياً",
    support: (n: string) => `ادعم ${n}`,
    barVerifying: "قيد التحقق: لا يقبل كفالةً جديدة الآن",
    barSimilar: "أطفالٌ جاهزون",
    barReserved: "محجوزٌ الآن",
    notOpen: "لم يُفتح الدفع لهذا الطفل بعد.",
    openChildren: "شاهد من يقبل كفالةً الآن",
  },
  en: {
    ...COPY_HEAD.en,
    kinds: {
      qualification: {
        label: "Capability building",
        text: "Fund the qualification journey: sessions, follow-up, and trait measurement before and after.",
      },
      in_kind: {
        label: "In-kind support",
        text: "School bags, clothing, food, devices… delivered and documented with photos and reports.",
      },
    } as Record<SupportKind, { label: string; text: string }>,
    badAmount: "Please enter a valid amount (5 or more)",
    createFailed: "The sponsorship could not be created",
    verifying:
      "This file is being verified, so it can't take a new sponsorship until its review is complete. You can follow it or choose another child.",
    created: "Your sponsorship request is registered; complete the payment from your dashboard",
    unexpected: "Something unexpected went wrong",
    back: "← Back to the directory",
    fileNo: (c: string) => `File no. ${c}`,
    full: "Fully sponsored",
    female: "Girl",
    male: "Boy",
    years: "years",
    ages: {
      under_6: "Under 6",
      age_6_11: "6–11",
      age_12_14: "12–14",
      age_15_17: "15–17",
      age_18_plus: "18+",
      unknown: "Unknown",
    } as Record<string, string>,
    needsH: "Monthly need in detail",
    needCats: {
      education: "Education",
      health: "Health",
      food: "Food",
      housing: "Housing",
      clothing: "Clothing",
      other: "Other",
    } as Record<string, string>,
    org: (country: string) => `An approved field organisation in ${country}`,
    monthlyNeed: "Monthly need",
    covered: "Their need is fully covered",
    coveredPct: (p: number, rest: string) => `${p}% covered, ${rest} still needed`,
    paidNow: (rest: string) => `Part of the need is being paid now, ${rest} still needed`,
    amount: (c: string) => `Monthly sponsorship amount (${c})`,
    amountOnce: (c: string) => `One-time amount (${c})`,
    fullRest: "The full remaining amount",
    publishedAmount: (a: string) =>
      `The approved monthly sponsorship amount for a child in this country: ${a}.`,
    usePublished: "Use the approved amount",
    fixedAmount: (a: string) =>
      `The monthly sponsorship for a child in this country is a fixed amount approved by the administration: ${a}, no more and no less. You can still support the country once with any amount.`,
    aboveFixed: (a: string) =>
      `Monthly sponsorship for this child is exactly the approved amount (${a}).`,
    belowPublished: (a: string) =>
      `Monthly sponsorship for this child is no less than the approved amount for its country (${a}).`,
    currencyUnpublished: (c: string) =>
      `No sponsorship amount is approved in ${c} for this country. Choose the approved amount's currency.`,
    message: "A message for the child (optional)",
    messagePh: "A word of encouragement: the field organization reviews it before it arrives",
    anonymous: "I'd like my sponsorship to stay anonymous",
    start: "Start sponsoring",
    startOnce: "Give now",
    proof: (n: number, total: number) =>
      `${n} of ${total} approved children have been fully sponsored through the platform so far.`,
    signIn: "Sign in to sponsor",
    signInOptional: "Have an account? Sign in to follow it in “My impact”",
    guestGeneral: "Or support this place now, no account needed",
    signInHint:
      "You stay here; once signed in your sponsorship is recorded with the same amount and you go on to payment.",
    toPayment: "Recording your sponsorship and moving to payment…",
    payLater:
      "Your sponsorship is recorded; complete the payment from «My impact» whenever you like.",
    cadence: "Type of giving",
    monthly: "Monthly",
    once: "One time",
    moreOptions: "One time, a message, or no name",
    impactFull: (name: string) => `Completes ${name}'s monthly need`,
    impactPart: (pct: number, name: string) => `Covers ${pct}% of ${name}'s monthly need`,
    impactOnce: (name: string) => `A one-time gift for ${name}. Its receipt is in “My impact”`,
    restored: "We kept what you chose before signing in: the amount and your message.",
    activates:
      "The sponsorship starts once payment is confirmed, and you can end it from your dashboard at any time; it stops after the last paid month.",
    continueTo: (k: string, n: string) => `Continue: ${k} for ${n}`,
    follow:
      "Follow it in “My impact”: what is recorded of its preparation and delivery shows there.",
    remainingMonthly: "Still needed monthly",
    support: (n: string) => `Support ${n}`,
    barVerifying: "Under verification: not taking new sponsorships yet",
    barSimilar: "Children ready now",
    barReserved: "Reserved now",
    notOpen: "Payment is not open for this child yet.",
    openChildren: "See children who can take a sponsor now",
  },
});

const NEXT_STEP = "[data-child-offer] a, [data-excess-offer], [data-start]";

const orphanQuery = (orphanId: string) =>
  queryOptions({
    queryKey: ["orphan", orphanId],
    // خادمٌ لا يجيب لا يعلّق الصفحة: عند الحدّ تُرسم «تعذّر» مع إعادة المحاولة.
    queryFn: () =>
      withTimeout(getPublicOrphan({ data: { id: orphanId } }), () => ({
        orphan: null,
        failed: true as boolean,
      })),
  });

// «أدفع من» وطرق الدفع تُحمَّل حين تظهر فقط، فلا تثقل حزمة الصفحات الأخرى.
const LazyPayRoutePanel = lazy(() =>
  import("@/components/payments/PayRoutePanel").then((m) => ({ default: m.PayRoutePanel })),
);

export const Route = createFileRoute("/orphans/$orphanId")({
  // ملفٌّ غير متاح يُرسم داخل الصفحة (OrphanUnavailable) بطريقٍ إلى الدليل، لا صفحة 404 عامّة.
  // معرّفٌ ليس uuid (كرموز العرض DEMO-…) يُحسم هنا 404 قبل أن يرمي مدقّق الخادم 500.
  loader: ({ context, params }) => {
    assertOrphanId(params.orphanId);
    return context.queryClient.ensureQueryData(orphanQuery(params.orphanId));
  },
  head: ({ loaderData, match }) => {
    const l = match.context.locale ?? "ar";
    const c = copyOf(COPY_HEAD, l);
    const brand = brandFor(l);
    if (!loaderData?.orphan) {
      return {
        meta: [
          { title: pageTitle(c.unavailable, true, l) },
          { name: "description", content: c.unavailable },
          { property: "og:title", content: pageTitle(c.unavailable, true, l) },
          { property: "og:description", content: c.unavailable },
          { property: "og:type", content: "website" },
          { name: "twitter:card", content: "summary" },
          { name: "robots", content: CHILD_PAGE_ROBOTS },
        ],
      };
    }
    const title = `${c.sponsorOf(isolate(loaderData.orphan.display_name))} · ${brand.name} · ${brand.slogan}`;
    // معاينة المشاركة تُخزَّن عند المنصّات بعد انتهاء الموافقة نفسها، فلا
    // تحمل اسم الطفل: عنوانٌ عامّ للملف، والاسم يبقى في الصفحة لمن يفتحها.
    const shareTitle = `${c.shareTitle} · ${brand.name} · ${brand.slogan}`;
    const description = brand.description;
    return {
      // صفحة الطفل ليست للفهرسة ولا لخزائن البحث (CP-13): لا `noindex` فقط بل
      // لا نسخة مخزّنة ولا مقتطف ولا صورة. والدليل `/orphans` هو المفهرَس.
      // ولا بيانات منظّمة هنا: كانت تصف الطفل «عرضاً» بسعرٍ و«متوفّر/نفد»،
      // وكانت تحمل اسمه خاماً داخل <script> فيكسره اسمٌ فيه `</script>`
      // (APP-01). وأيّ JSON-LD مستقبلاً يمرّ بـ`jsonLdScript` وحدها.
      meta: [
        { title },
        { name: "robots", content: CHILD_PAGE_ROBOTS },
        { name: "description", content: description },
        { property: "og:title", content: shareTitle },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  component: OrphanRoute,
});

function OrphanRoute() {
  const { orphanId } = Route.useParams();
  const { data, refetch, isFetching } = useSuspenseQuery(orphanQuery(orphanId));
  if (data.orphan) return <OrphanDetail />;
  return data.failed ? (
    <OrphanUnavailable failed busy={isFetching} onRetry={() => void refetch()} />
  ) : (
    <OrphanUnavailable />
  );
}

function OrphanDetail() {
  const { orphanId } = Route.useParams();
  const { data } = useSuspenseQuery(orphanQuery(orphanId));
  const { user } = useAuth();
  const navigate = useNavigate();
  const locale = useLocale();
  const t = useCopy(COPY);
  // أسماء المسارات من مكانها الواحد، كما في «اختر أثرك» في الصفحة الأولى.

  // الصفحة تُرسَم أولاً بما يراه الزائر، ثم تُعاد قراءتها بجلسة المستخدم:
  // من مُنح الإذن، ودائرة الطفل، يرون ما يحقّ لهم. بدونها كان الكلّ زائراً.
  const fetchAuthed = useServerFn(getOrphanViewAuthed);
  const { data: authed } = useQuery({
    queryKey: ["orphan-authed", orphanId, user?.id],
    queryFn: () => fetchAuthed({ data: { orphanId } }),
    enabled: Boolean(user),
  });
  const orphan = authed?.orphan ?? data.orphan!;
  const submit = useServerFn(createSponsorship);
  // شرط الثقة: ملفٌّ قيد التحقق لا يقبل كفالةً جديدة (الحارس في القاعدة؛ هنا يُشرح بدل أن يفشل).
  const { data: verification } = usePublicVerification(orphanId);
  const verifying = verification?.accepts === false;
  // ولا كفالة حيث لا يصل المال إلى جهة الطفل: يُقال قبل الزرّ، والخادم يرفضه عند البدء.
  const fetchOpen = useServerFn(getChildSupportOpen);
  const { data: supportOpen } = useQuery({
    queryKey: ["child-support-open", orphanId],
    queryFn: () => fetchOpen({ data: { orphanId } }),
    staleTime: 5 * 60_000,
  });
  const notOpen = supportOpen === false && !verifying;
  const pay = useServerFn(startCheckout);
  /** طريقة الدفع التي اختارها صاحب الحساب من طرق دولته؛ الخادم يعيد التحقّق منها. */
  const [payChoice, setPayChoice] = useState<PayChoice | null>(null);
  /** حال لوحة الطرق: الدفع ينتظر تحميلها، واليدوي يُرسل صراحةً حين يكون هو المتاح. */
  const [payPanel, setPayPanel] = useState({ loaded: false, online: false, manual: false });
  // إثباتٌ اجتماعي صادق: من أرقام المنصّة الحقيقية فقط، ويُخفى إن غابت.
  const fetchStats = useServerFn(getPlatformStats);
  const { data: stats } = useQuery({
    queryKey: ["platform-stats"],
    queryFn: () => fetchStats(),
    staleTime: 10 * 60_000,
  });

  const percent = fundingPercent(orphan.monthly_need, orphan.funded_monthly);
  // المتبقّي بعد من يكفله ومن يدفع له الآن: ما يقبله الباب، لا أكثر.
  const { offer, refresh: refreshOffer } = useChildOffer(orphanId, user?.id);
  const gap = Math.max(0, Number(orphan.monthly_need) - Number(orphan.funded_monthly));
  const remaining = offer ? Number(offer.room) : gap;
  const reserved = offer?.state === "reserved" && !verifying && !notOpen;
  /** إلى ما بقي له، أو الزرّ. والزرّ مقفلٌ لحظةَ يتغيّر المبلغ (لوحة الطرق تُقرأ من جديد): فإلى حقل المبلغ. */
  const standOnNext = () =>
    focusFirst(() => [
      ...document.querySelectorAll<HTMLElement>(NEXT_STEP),
      document.getElementById("amount"),
    ]);
  /** رُفض البدء: تُقرأ حال الطفل من جديد، ثم يذهب التركيز إلى ما بقي. وعرض الزيادة كان على الحال التي مضت. */
  const refused = async () => {
    await refreshOffer();
    setExcessOffer(null);
    standOnNext();
  };
  const surplus = Math.max(0, Number(orphan.funded_monthly) - Number(orphan.monthly_need));
  // بدائل جاهزة لملفٍّ قيد التحقق، بفجوته أو باحتياجه كلّه إن غُطّي.
  const similarAmount = Math.round(remaining > 0 ? remaining : Number(orphan.monthly_need));
  const { data: similar } = useSimilarReady(orphanId, similarAmount, verifying || reserved);
  const hasSimilar = (similar?.suggestions.length ?? 0) > 0;

  // ما يفتحه الفائض يُقرأ من القاعدة: الكتالوج يتغيّر، وحسابه في الواجهة
  // يجعل العرض يتخلّف عنه.
  // بناء الأهلية: ما اشتُرِي وأين وصل. لا تُسقط الصفحة إن غاب.
  const fetchQualification = useServerFn(getOrphanQualification);
  const { data: qualification } = useQuery({
    queryKey: ["qualification", orphanId],
    queryFn: () => fetchQualification({ data: { orphanId } }),
  });

  const fetchFunding = useServerFn(getFundingState);
  const { data: funding } = useQuery({
    queryKey: ["funding-state", orphanId],
    queryFn: () => fetchFunding({ data: { orphanId } }),
    enabled: surplus > 0,
  });
  // التفاصيل موجودةٌ في المُعاد أو غائبة — والقاعدة هي من تقرّر، لا هذه الصفحة.
  const detail = orphan.detail ?? null;
  // الصورة الخاصّة تُنزَّل بجلسة القارئ عند كلّ عرض؛ لا رابط موقَّعاً يبقى بعد سحب الموافقة.
  const { url: privatePhoto } = usePrivateFile(CHILD_PHOTO_BUCKET, detail?.photo_path);

  const [amount, setAmount] = useState(String(remaining > 0 ? Math.round(remaining) : 50));
  // عملة الدفع تتبع بلد الكافل لا بلد الطفل: عملة بلده افتراضاً إن كانت ممّا يُدفع به
  // (لها سعرٌ مخزَّن ويحصّل بها المزوّد)، وإلا عملة الملفّ بلا تحويل؛ وما سواهما خيارٌ
  // صريح باسم العملة. تعذّر القراءة = عملة الملفّ وحدها كما كان.
  const fetchPayOptions = useServerFn(getPayOptions);
  const { data: payData } = useQuery({
    queryKey: ["pay-options", orphanId, orphan.currency],
    queryFn: () => fetchPayOptions({ data: { orphanId, currency: orphan.currency } }),
    staleTime: 5 * 60_000,
  });
  const payer = usePayerCurrency();
  const payerCurrency = payer.currency;
  const payOptions = useMemo(
    () => withPayerCurrency(payData ?? needOnly(orphan.currency), payerCurrency),
    [payData, orphan.currency, payerCurrency],
  );
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  // ما اختاره الداعم يُحترم ما دام ممّا يُدفع به؛ وإلا الأولى (عملة بلده أو عملة الملفّ).
  const payCurrency = sheetPayCurrency(payOptions, chosenCurrency);
  const need = Number(orphan.monthly_need);
  const presets = presetsIn(payOptions, payCurrency, need, remaining);
  // مبلغ الكفالة الشهرية الذي نشرته الإدارة لدولة الطفل (وإلا DEFAULT). بلا منشور يبقى ما كان.
  // لا تحويل: يُقترح بعملة الدفع إن نُشر بها، وإلا بعملة منشورةٍ يُدفع بها ومعه «≈» المعتاد.
  const fetchAmount = useServerFn(getSponsorshipAmount);
  const childCountry = resolveCountry(orphan.country);
  const { data: published } = useQuery({
    queryKey: ["sponsorship-amount", childCountry],
    queryFn: () => fetchAmount({ data: { country: childCountry } }),
    staleTime: 5 * 60_000,
  });
  const fixed = suggestedAmount(
    published,
    payCurrency,
    payOptions.options.map((o) => o.currency),
  );
  const fixedLabel = fixed ? formatMoney(fixed.amount, fixed.currency, locale) : "";
  /** ما لمسه الداعم (كتب أو اختار أو استُعيد) لا يغيّره المقترح المنشور. */
  const touched = useRef(false);
  // المقترح ما بقي فعلاً: قرأنا بعد الرسم أن غيره يدفع جزءاً منه.
  useEffect(() => {
    if (touched.current || fixed || remaining <= 0 || remaining >= gap) return;
    setAmount(String(presets.gap ?? Math.round(remaining)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);
  useEffect(() => {
    if (!fixed || touched.current) return;
    if (fixed.currency !== payCurrency) setChosenCurrency(fixed.currency);
    setAmount(String(fixed.amount));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixed?.currency, fixed?.amount]);
  const quote = quoteFor(payOptions, Number(amount), payCurrency);
  /** ما يُقيَّد لحاجة الطفل من المبلغ المكتوب، بعملة الملفّ */
  const credited = quote?.credited.amount ?? 0;
  function switchCurrency(next: string) {
    if (next === payCurrency) return;
    // typed by hand: the number stays; picked from the suggestions: the same suggestion
    setAmount(
      amountAfterSwitch(
        presetKeyOf(presets, Number(amount)),
        amount,
        presetsIn(payOptions, next, need, remaining),
      ),
    );
    setChosenCurrency(next);
    setExcessOffer(null);
  }
  // عملة الكافل تُعرف بعد التركيب: المقترح المختار يصير المقترح نفسه بها، والمكتوب يبقى.
  const shownCurrency = useRef(payCurrency);
  useEffect(() => {
    const from = shownCurrency.current;
    shownCurrency.current = payCurrency;
    if (from === payCurrency || chosenCurrency) return;
    setAmount((typed) =>
      amountAfterSwitch(
        presetKeyOf(presetsIn(payOptions, from, need, remaining), Number(typed)),
        typed,
        presetsIn(payOptions, payCurrency, need, remaining),
      ),
    );
  }, [payCurrency, chosenCurrency, payOptions, need, remaining]);
  const [anonymous, setAnonymous] = useState(false);
  // الشهري هو الأصل، والعطاء لمرّة واحدة بابٌ أخفّ لأوّل خطوة (الخادم يقبل النوعين).
  const [cadence, setCadence] = useState<"monthly" | "one_time">("monthly");
  /** مبلغٌ ثابت منشور بعملة الدفع الحالية: الحقل مقفلٌ عليه للكفالة الشهرية */
  const amountLocked =
    cadence === "monthly" && fixed?.mode === "fixed" && fixed.currency === payCurrency;
  useEffect(() => {
    if (amountLocked && fixed) setAmount(String(fixed.amount));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountLocked, fixed?.amount]);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mode, setMode] = useState<"monthly" | SupportKind>("monthly");
  const [message, setMessage] = useState("");
  /** «عمّن هذا العطاء؟»: null = «عنّي». واحدٌ للضيف ولصاحب الحساب، ويبقى عبر الدخول. */
  const [dedication, setDedication] = useState<GiftRelation | null>(null);
  // ما اختير من الخيارات المطويّة (مسوّدةٌ مستعادة أو مقترح) يبقى ظاهراً، فلا يُخفى اختيارٌ فعّال
  useEffect(() => {
    if (cadence === "one_time" || message || anonymous) setMoreOpen(true);
  }, [cadence, message, anonymous]);
  const [pending, setPending] = useState(false);
  // قبل المبلغ لا بعده: محجوزٌ الآن، أو له فيه كفالةٌ أو طلب، أو سبق أن أعطاه مرّة.
  const note = verifying || notOpen ? null : offerNote(offer, Boolean(user), cadence === "monthly");
  const blocked = note === "reserved" || note === "request" || note === "sponsorship";
  /** الشهرية بلا حسابٍ للطفل كلّه؛ وما بقي من طفلٍ مكفولٍ بعضُه يُكمله صاحب حساب. */
  const guestMonthly = !user && cadence === "monthly" && offer?.guest !== false;
  // العائد من الدخول يجد ما اختاره كما تركه (UX-09): المبلغ والرسالة والإخفاء.
  // يُقرأ بعد التركيب (sessionStorage في المتصفّح وحده) ثم يُمحى.
  const [restored, setRestored] = useState(false);
  /* مقترح الوضع التجريبي الذي ضغط الزائر «استعمله»: يُخفى حين تُنشأ الكفالة الحقيقية فعلاً */
  const usedProposal = useRef<string | null>(null);
  useEffect(() => {
    const draft = loadDraft(orphanId);
    if (!draft) return;
    clearDraft(orphanId);
    touched.current = true;
    setAmount(draft.amount);
    // the amount was typed in this currency; it is honoured once the options confirm it is payable
    setChosenCurrency(draft.currency);
    setMessage(draft.message);
    setAnonymous(draft.anonymous);
    setDedication(draft.dedication);
    // one-time stays one-time: the type of gift is part of what the visitor chose
    setCadence(draft.cadence);
    setMode("monthly");
    setRestored(true);
    requestAnimationFrame(() =>
      document.getElementById("sponsor-form")?.scrollIntoView({ block: "center" }),
    );
  }, [orphanId]);
  // اقتراح التجاوز يُملأ من ردّ الخادم حين يزيد المبلغ عن المتبقّي.
  const [excessOffer, setExcessOffer] = useState<{
    gap: number;
    excess: number;
    suggestions: SuggestedOrphan[];
  } | null>(null);

  /** afterAuth: called from the in-page sign-in, before `user` has refreshed in this render */
  async function onSponsor(confirmExcess = false, afterAuth = false) {
    // the draft only bridges a full-page sign-in (OAuth); signed in here, it has served its purpose
    if (afterAuth) clearDraft(orphanId);
    if (!user && !afterAuth) {
      saveDraft({
        orphanId,
        name: orphan.display_name,
        amount,
        message,
        anonymous,
        dedication,
        currency: payCurrency,
        cadence,
      });
      navigate({ to: "/auth", search: { redirect: `/orphans/${orphanId}` } });
      return;
    }
    const value = amountLocked && fixed ? fixed.amount : Number(amount);
    if (!Number.isFinite(value) || value < 5) {
      toast.error(t.badAmount);
      return;
    }
    if (cadence === "monthly") {
      const verdict = amountVerdict(published, payCurrency, value);
      if (verdict === "below") {
        const own = published?.amounts.find((a) => a.currency === payCurrency);
        toast.error(t.belowPublished(own ? formatMoney(own.amount, own.currency, locale) : ""));
        return;
      }
      if (verdict === "above") {
        const own = published?.amounts.find((a) => a.currency === payCurrency);
        toast.error(t.aboveFixed(own ? formatMoney(own.amount, own.currency, locale) : ""));
        return;
      }
      if (verdict === "currency") {
        toast.error(t.currencyUnpublished(payCurrency));
        return;
      }
    }
    setPending(true);
    try {
      const res = await submit({
        data: {
          orphanId,
          amount: value,
          type: cadence,
          isAnonymous: anonymous,
          message: message.trim() || undefined,
          confirmExcess,
          ...(confirmExcess && excessOffer ? { seenExcess: excessOffer.excess } : {}),
          ...(dedication ? { dedication } : {}),
          ...(payCurrency !== orphan.currency ? { currency: payCurrency } : {}),
        },
      });
      if (!res.ok) {
        // التجاوز ليس خطأً: يُعرض اقتراحاً لا رسالة حمراء.
        if ("needsExcessConfirmation" in res && res.needsExcessConfirmation) {
          setExcessOffer({
            gap: res.gap,
            excess: res.excess,
            suggestions: res.suggestions,
          });
          standOnNext();
          return;
        }
        toast.error((await refusalText(res, locale)) ?? t.createFailed);
        await refused();
        return;
      }
      setExcessOffer(null);
      clearDraft(orphanId);
      if (usedProposal.current) trialSlots?.dismissProposal(usedProposal.current);
      // الدفع مباشرةً بعد «ابدأ»: لا يُترك الداعم يبحث عن «أكمل الدفع» في لوحته.
      toast.success(t.toPayment);
      try {
        const { checkoutRequest } = await import("@/lib/checkout-route");
        const request = checkoutRequest({ ...payPanel, choice: payChoice });
        // اللوحة لم تُحمَّل بعد (دخولٌ للتوّ): الكفالة تنتظر الدفع في «أثري» بطرق دولته.
        if (!request) throw new Error("panel_not_ready");
        const checkout = await pay({
          data: {
            sponsorshipId: res.sponsorshipId,
            ...request,
            storedCountry: (await import("@/lib/payer-country")).readStoredPayerCountry(),
          },
        });
        if (checkout.ok) {
          window.location.href = checkout.checkoutUrl;
          return;
        }
        // لا تحويل صامت إلى طريقةٍ أخرى: يُقال السبب، والكفالة تنتظر الدفع في «أثري».
        const why = await refusalText(checkout, locale);
        if (why) toast.error(why);
      } catch {
        /* falls through to «أثري», where the payment waits at the top */
      }
      toast.message(t.payLater);
      navigate({ to: "/dashboard" });
    } catch {
      toast.error(t.unexpected);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10">
        <Link
          to="/orphans"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        >
          {t.back}
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <MuralImage
                photoUrl={privatePhoto ?? detail?.photo_url ?? null}
                displayName={orphan.display_name}
                register={registerFor(orphan.status, percent)}
                className="aspect-[16/9] bg-secondary"
                priority
              />
              <div className="p-6">
                <ChildPublicHeader
                  orphanId={orphan.id}
                  name={<Name>{orphan.display_name}</Name>}
                  badges={
                    <>
                      <FollowButton
                        child={{ id: orphan.id, name: orphan.display_name }}
                        className="ms-auto"
                      />
                      {detail?.real_name && (
                        <span className="text-sm text-muted-foreground">
                          (<Name>{detail.real_name}</Name>)
                        </span>
                      )}
                      <Badge variant="secondary">{t.fileNo(orphan.code)}</Badge>
                      {orphan.status === "fully_sponsored" && <Badge>{t.full}</Badge>}
                    </>
                  }
                  meta={[
                    orphan.gender === "female" ? t.female : t.male,
                    orphan.age_band !== "unknown" && `${t.ages[orphan.age_band]} ${t.years}`,
                    (orphan.country ?? orphan.region) && (
                      <>
                        <MapPin className="size-4" aria-hidden="true" />{" "}
                        {[placeLabel(orphan.country, orphan.region, locale), detail?.city]
                          .filter(Boolean)
                          .join(locale === "ar" ? "، " : ", ")}
                      </>
                    ),
                    orphan.education_stage && (
                      <>
                        <GraduationCap className="size-4" aria-hidden="true" />{" "}
                        {orphan.education_stage}
                      </>
                    ),
                  ]}
                />

                {/* كم نعرف عنه — قبل القصّة، لأنّ الثقة تسبق التعاطف. */}
                <TrustSignals
                  className="mt-4 rounded-xl bg-secondary/60 px-3 py-2"
                  profileSections={orphan.profile_sections}
                  consentDocumented={orphan.consent_documented}
                  building={orphan.building}
                  recentReport={orphan.recent_report}
                />

                {detail?.story && (
                  <p className="mt-6 whitespace-pre-line text-base leading-8">{detail.story}</p>
                )}
                <Button asChild variant="outline" className="mt-5">
                  <Link to="/ask" search={{ child: orphanId }}>
                    {locale === "ar" ? "اسأل عن هذا الملفّ" : "Ask about this profile"}
                  </Link>
                </Button>
              </div>
            </div>

            {/* الحاجب: يُعرض حين لا إذن، ويختفي حين يُؤذن. */}
            {!orphan.may_view_detail && (
              <AccessGate
                orphanId={orphanId}
                orphanName={orphan.display_name}
                access={orphan.access}
                signedIn={Boolean(user)}
              />
            )}

            {/* البروفايل — يُقرأ بحسب الصلة، والقاعدة هي من تقسم. */}
            {user && <OrphanProfilePanel orphanId={orphanId} orphanName={orphan.display_name} />}

            {/* ما تمنحه الإدارة يظهر هنا قسماً قسماً، وما لم يُمنح مقفلٌ يدلّ على طريقه. */}
            {user && (
              <ScopedSections
                orphanId={orphanId}
                onRequest={
                  orphan.may_view_detail
                    ? undefined
                    : () =>
                        document
                          .getElementById("gate-title")
                          ?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
              />
            )}

            {(detail?.needs.length ?? 0) > 0 && (
              <div className="mt-6 rounded-2xl border border-border bg-card p-6">
                <h2 className="text-lg font-bold">{t.needsH}</h2>
                <ul className="mt-4 divide-y divide-border">
                  {(detail?.needs ?? []).map((need) => (
                    <li key={need.id} className="flex items-center justify-between py-3">
                      <div>
                        <p className="text-sm font-semibold">
                          {need.title ?? t.needCats[need.category] ?? need.category}
                        </p>
                        {need.title && (
                          <p className="text-xs text-muted-foreground">
                            {t.needCats[need.category] ?? need.category}
                          </p>
                        )}
                      </div>
                      <span className="text-sm font-bold text-primary">
                        {formatMoney(need.monthly_amount, orphan.currency, locale)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {orphan.org_approved && childCountry && (
              <p
                className="mt-6 flex items-center gap-2 rounded-2xl border border-border bg-card p-6 font-semibold"
                data-child-org
              >
                <Building2 className="size-5 shrink-0 text-shore-need" aria-hidden="true" />
                {t.org(countryName(childCountry, locale))}
              </p>
            )}
          </div>

          <aside className="lg:sticky lg:top-24 lg:self-start">
            {/* ثلاثة أبواب متساوية من مصدرها الواحد: التبديل يغيّر اللوحة ولا يغادر الصفحة. */}
            <ChildTrackTabs value={mode} onChange={setMode} className="mb-3" />
            {mode === "monthly" ? (
              <div
                id="sponsor-form"
                className="rounded-2xl border border-border bg-card p-6 shadow-sm"
              >
                <p className="text-sm text-muted-foreground">{t.monthlyNeed}</p>
                <p className="mt-1 text-3xl font-bold text-primary">
                  {formatMoney(orphan.monthly_need, orphan.currency, locale)}
                </p>
                <CrossingProgress percent={percent} className="mt-4" />
                <p className="mt-2 text-xs text-muted-foreground">
                  {surplus > 0 || offer?.state === "full"
                    ? t.covered
                    : remaining > 0 && remaining < gap
                      ? t.paidNow(formatMoney(remaining, orphan.currency, locale))
                      : offer?.state === "reserved"
                        ? t.barReserved
                        : t.coveredPct(percent, formatMoney(gap, orphan.currency, locale))}
                </p>

                {surplus > 0 && (
                  <SurplusBadge
                    surplus={surplus}
                    currency={orphan.currency}
                    unlocks={funding?.state?.surplus_unlocks ?? null}
                    className="mt-4"
                  />
                )}

                <div className="mt-6 space-y-4">
                  {verifying && (
                    <p
                      role="status"
                      className="rounded-xl border border-border bg-secondary/60 px-3 py-2 text-sm leading-7"
                    >
                      {t.verifying}
                    </p>
                  )}
                  {note && <OfferNote kind={note} mineId={offer?.mine?.id} />}
                  {(verifying || note === "reserved") && (
                    <SimilarReadyChildren orphanId={orphanId} amount={similarAmount} />
                  )}
                  {restored && (
                    <p
                      role="status"
                      className="rounded-xl bg-shore-thrive/10 px-3 py-2 text-sm leading-7 text-shore-thrive"
                    >
                      {t.restored}
                    </p>
                  )}
                  {/* من الوضع التجريبي: مقترحٌ لا يُطبَّق إلا بضغطة، ولا يُعرض بعملةٍ لا تُقبل هنا */}
                  {ProposalOffer && (
                    <ProposalOffer
                      tracks={["sponsorship"]}
                      co={resolveCountry(orphan.country)}
                      usable={(p) => canPayIn(payOptions, p.currency)}
                      onUse={(p) => {
                        setChosenCurrency(p.currency);
                        setAmount(String(p.amount));
                        setCadence(p.cadence);
                        setExcessOffer(null);
                        usedProposal.current = p.id;
                      }}
                    />
                  )}
                  <PayCurrencyChoice
                    options={payOptions.options}
                    value={payCurrency}
                    onChange={switchCurrency}
                    payer={payer}
                  />
                  <div>
                    <Label htmlFor="amount">
                      {cadence === "one_time" ? t.amountOnce(payCurrency) : t.amount(payCurrency)}
                    </Label>
                    <Input
                      id="amount"
                      inputMode="numeric"
                      value={amountLocked && fixed ? String(fixed.amount) : amount}
                      readOnly={amountLocked}
                      aria-readonly={amountLocked || undefined}
                      aria-describedby={amountLocked ? "amount-fixed" : undefined}
                      data-amount-locked={amountLocked || undefined}
                      onChange={(e) => {
                        if (amountLocked) return;
                        // a typed amount pins its currency: «أدفع من» no longer moves it
                        setChosenCurrency((cur) => cur ?? payCurrency);
                        touched.current = true;
                        setAmount(e.target.value);
                      }}
                      className="mt-2"
                    />
                    <div className="mt-2 flex flex-wrap gap-2" hidden={amountLocked}>
                      {presets.gap !== null && (
                        <button
                          type="button"
                          onClick={() => {
                            touched.current = true;
                            setAmount(String(presets.gap));
                          }}
                          className="border-bridge text-bridge-ink inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-semibold hover:bg-bridge/10"
                        >
                          {t.fullRest}
                        </button>
                      )}
                      {presets.amounts.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            touched.current = true;
                            setAmount(String(v));
                          }}
                          className="inline-flex min-h-11 min-w-14 items-center justify-center rounded-md border border-input px-4 text-sm tabular-nums hover:bg-secondary"
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                    {fixed && cadence === "monthly" && (
                      <div className="mt-3 flex flex-wrap items-center gap-2" data-published-amount>
                        <p
                          id={amountLocked ? "amount-fixed" : undefined}
                          className="text-small text-muted-foreground"
                        >
                          {fixed.mode === "fixed"
                            ? t.fixedAmount(fixedLabel)
                            : t.publishedAmount(fixedLabel)}
                        </p>
                        {!amountLocked &&
                          (fixed.currency !== payCurrency || Number(amount) !== fixed.amount) && (
                            <button
                              type="button"
                              onClick={() => {
                                touched.current = true;
                                if (fixed.currency !== payCurrency) switchCurrency(fixed.currency);
                                setAmount(String(fixed.amount));
                              }}
                              className="text-small inline-flex min-h-11 items-center rounded-md border border-input px-4 font-semibold hover:bg-secondary"
                            >
                              {t.usePublished}
                            </button>
                          )}
                      </div>
                    )}
                    <FxNote quote={quote} childName={orphan.display_name} className="mt-3" />
                  </div>

                  {/* الأصل شهريٌّ بعملة بلد الدافع؛ لمرّة واحدة والرسالة وإخفاء الاسم مطويّة */}
                  <details
                    data-more-options
                    open={moreOpen}
                    onToggle={(e) => setMoreOpen(e.currentTarget.open)}
                    className="group/more rounded-xl border border-border"
                  >
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
                      {t.moreOptions}
                      <ChevronDown
                        className="size-4 shrink-0 transition-transform group-open/more:rotate-180 motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                    </summary>
                    <div className="space-y-4 px-3 pb-3">
                      <div
                        role="radiogroup"
                        aria-label={t.cadence}
                        className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1"
                      >
                        {(["monthly", "one_time"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            role="radio"
                            aria-checked={cadence === k}
                            onClick={() => setCadence(k)}
                            className={cn(
                              "min-h-11 rounded-lg text-sm font-bold transition-colors",
                              cadence === k
                                ? "bg-card text-foreground shadow-raise dark:bg-foreground/10"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            {k === "monthly" ? t.monthly : t.once}
                          </button>
                        ))}
                      </div>
                      <div>
                        <Label htmlFor="message">{t.message}</Label>
                        <Textarea
                          id="message"
                          value={message}
                          onChange={(e) => setMessage(e.target.value)}
                          rows={3}
                          className="mt-2"
                          placeholder={t.messagePh}
                        />
                      </div>

                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                        <Checkbox
                          checked={anonymous}
                          onCheckedChange={(v) => setAnonymous(v === true)}
                        />
                        {t.anonymous}
                      </label>
                    </div>
                  </details>
                  <DedicationSlot value={dedication} onChange={setDedication} />

                  <ImpactLine
                    text={
                      // لا وعد بأثر مبلغٍ لا يُدفع الآن
                      notOpen || blocked
                        ? null
                        : cadence === "one_time"
                          ? t.impactOnce(isolate(orphan.display_name))
                          : credited >= remaining && remaining > 0
                            ? t.impactFull(isolate(orphan.display_name))
                            : credited > 0 && need > 0
                              ? t.impactPart(
                                  Math.min(100, Math.round((credited / need) * 100)),
                                  isolate(orphan.display_name),
                                )
                              : null
                    }
                  />

                  {excessOffer && (
                    <ExcessSuggestion
                      gap={excessOffer.gap}
                      excess={excessOffer.excess}
                      currency={orphan.currency}
                      suggestions={excessOffer.suggestions}
                      pending={pending}
                      onUseGapOnly={() => {
                        // the remaining gap as it is written in the payment currency
                        setAmount(
                          String(
                            presetsIn(payOptions, payCurrency, need, excessOffer.gap).gap ??
                              Math.round(excessOffer.gap),
                          ),
                        );
                        setExcessOffer(null);
                        standOnNext();
                      }}
                      onConfirm={() => void onSponsor(true)}
                    />
                  )}

                  {/* الضيف يكفل شهرياً بلا حساب: الشهر الأوّل أولاً، ولا تحصيل ثانٍ قبل تسجيله. */}
                  {guestMonthly && !notOpen && !blocked && (
                    <SupporterModeGate>
                      <GuestChildMonthly
                        orphanId={orphanId}
                        amount={Number(amount) || 0}
                        currency={payCurrency}
                        unsent={message.trim() !== "" || anonymous}
                        dedication={dedication}
                        onRefused={() => void refused()}
                        panel={(onMethod, onState) => (
                          <Suspense fallback={null}>
                            <LazyPayRoutePanel
                              audience="guest"
                              amount={Number(amount) || 0}
                              currency={payCurrency}
                              recurring
                              onMethod={onMethod}
                              onState={onState}
                            />
                          </Suspense>
                        )}
                      />
                    </SupporterModeGate>
                  )}
                  {notOpen && (
                    <div
                      role="status"
                      data-support-not-open
                      className="rounded-xl border border-border bg-secondary/60 px-3 py-2 text-sm leading-7"
                    >
                      <p id="support-not-open">{t.notOpen}</p>
                      <Link
                        to="/orphans"
                        search={{ funding: "open" }}
                        className="inline-flex min-h-11 items-center font-bold text-primary underline-offset-4 hover:underline"
                      >
                        {t.openChildren}
                      </Link>
                    </div>
                  )}
                  <SupporterModeGate>
                    {user && !notOpen && !blocked && (
                      <div className="mb-3">
                        <Suspense fallback={null}>
                          <LazyPayRoutePanel
                            audience="account"
                            amount={Number(amount) || 0}
                            currency={payCurrency}
                            recurring={cadence === "monthly"}
                            onMethod={setPayChoice}
                            onState={setPayPanel}
                          />
                        </Suspense>
                      </div>
                    )}
                    {user || notOpen || blocked ? (
                      <Button
                        className="w-full"
                        size="lg"
                        data-start
                        onClick={() => void onSponsor()}
                        disabled={pending || verifying || notOpen || blocked || !payPanel.loaded}
                        aria-describedby={
                          notOpen ? "support-not-open" : blocked ? "child-offer-note" : undefined
                        }
                      >
                        {pending && <Loader2 className="size-4 animate-spin" />}
                        {cadence === "one_time" ? t.startOnce : t.start}
                      </Button>
                    ) : (
                      // الدخول في الصفحة نفسها، ثم تُسجَّل الكفالة وينتقل إلى الدفع دون نقرةٍ ثانية.
                      <AuthDialog
                        title={t.signIn}
                        hint={t.signInHint}
                        onDone={() => void onSponsor(false, true)}
                        trigger={(open) => (
                          <Button
                            // a long label wraps instead of widening the page on phones
                            className="mt-2 h-auto min-h-12 w-full py-2 whitespace-normal"
                            size="lg"
                            // guest first: paying never waits for an account, so signing in is the
                            // secondary choice for a monthly guest, and the main one only for once
                            variant={guestMonthly ? "outline" : "default"}
                            data-start
                            data-sponsor-sign-in
                            disabled={pending}
                            onClick={() => {
                              saveDraft({
                                orphanId,
                                name: orphan.display_name,
                                amount,
                                message,
                                anonymous,
                                dedication,
                                currency: payCurrency,
                                cadence,
                              });
                              open();
                            }}
                          >
                            {pending && <Loader2 className="size-4 animate-spin" />}
                            {guestMonthly ? t.signInOptional : t.signIn}
                          </Button>
                        )}
                      />
                    )}
                  </SupporterModeGate>
                  {/* والضيف لا يُحجب: يدعم مكان الطفل بلا حساب. */}
                  {!user && resolveCountry(orphan.country) && (
                    <Link
                      to="/support"
                      search={{ c: resolveCountry(orphan.country) ?? "" }}
                      data-guest-general
                      className="mt-2 inline-flex min-h-11 w-full items-center justify-center text-sm font-bold text-primary underline-offset-4 hover:underline"
                    >
                      {t.guestGeneral}
                    </Link>
                  )}

                  {stats && stats.totalOrphans > 0 && stats.fullySponsored > 0 && (
                    <p className="text-center text-xs leading-6 text-muted-foreground">
                      {t.proof(stats.fullySponsored, stats.totalOrphans)}
                    </p>
                  )}
                  <p className="flex items-start gap-2 text-xs leading-6 text-muted-foreground">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-shore-thrive" />
                    {t.activates}
                  </p>
                </div>
              </div>
            ) : (
              <div
                id="sponsor-form"
                className="rounded-2xl border border-border bg-card p-6 shadow-sm"
              >
                <p className="font-semibold">{t.kinds[mode].label}</p>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">{t.kinds[mode].text}</p>
                <Button asChild className="mt-5 w-full" size="lg">
                  <Link
                    to="/support"
                    search={{
                      orphan: orphan.id,
                      name: orphan.display_name,
                      kind: mode,
                      // المبلغ المقترح في «ادعم» يأتي من فجوة الطفل بعملته.
                      ...(remaining > 0 ? { gap: remaining, cur: orphan.currency } : {}),
                    }}
                  >
                    {t.continueTo(t.kinds[mode].label, isolate(orphan.display_name))}
                  </Link>
                </Button>
                <p className="mt-3 text-xs text-muted-foreground">{t.follow}</p>
              </div>
            )}
          </aside>
        </div>

        {qualification?.programs && qualification.programs.length > 0 && (
          <div className="mt-12 border-t border-border/70 pt-10">
            <QualificationPanel programs={qualification.programs} />
          </div>
        )}
      </main>
      {/* على الجوال يقع نموذج الكفالة أسفل الصفحة بأربع شاشات؛ هذا الشريط
          يُبقي الفعل حاضراً ويقفز إليه. يُخفى على الشاشات الكبيرة حيث
          النموذج مثبّت في العمود الجانبي أصلاً. */}
      <SponsorCtaPanel
        subject={orphan.id}
        className={cn("sticky", ABOVE_TAB_BAR)}
        label={t.support(isolate(orphan.display_name))}
        verifying={verifying || notOpen || note === "reserved"}
        verifyingText={notOpen ? t.notOpen : verifying ? t.barVerifying : t.barReserved}
        pendingFile={verification?.level === "under_review"}
        similarLabel={t.barSimilar}
        hasSimilar={hasSimilar && !notOpen}
        lead={
          <>
            <p className="text-xs text-muted-foreground">{t.remainingMonthly}</p>
            <p className="text-bridge-ink text-base font-bold tabular-nums">
              {formatMoney(remaining, orphan.currency, locale)}
            </p>
          </>
        }
      />

      <SiteFooter />
    </div>
  );
}

/** the impact of this amount, shown before paying */
function ImpactLine({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p
      aria-live="polite"
      className="flex items-center gap-2 rounded-xl bg-bridge/8 px-3 py-2 text-sm font-semibold leading-7 text-bridge-ink"
    >
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-bridge" />
      {text}
    </p>
  );
}
