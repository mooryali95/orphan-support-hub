import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { Loader2 } from "lucide-react";

import { AuthDialog } from "@/components/auth/AuthDialog";
import { SupporterModeGate, useMayPledge } from "@/components/SupporterModeGate";
import { CelebrateMark } from "@/components/kit/Celebrate";
import type { MapActionContext } from "@/components/map/WorldMap";
import type { MapStats } from "@/components/map/demo-stats";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { countryName, normalize } from "@/lib/countries";
import { payableOptions } from "@/lib/currency";
import { readLastGift, saveLastGift, type LastGift } from "@/lib/last-gift";
import { forPlaceAr } from "@/lib/for-place";
import { claimStorageKey } from "@/lib/claim-token";
import { deviceId } from "@/lib/device-id";
import { startAccountCheckout, startGuestCheckout } from "@/lib/guest-checkout.functions";
import { getFundOffices } from "@/lib/fund-offices.functions";
import { formatMoney } from "@/lib/format";
import { refusalText } from "@/lib/refusal-text";
import { GUEST_AMOUNT_MIN } from "@/lib/guest-cap";
import { useGivingCopy, type GivingTrack } from "@/config/giving-tracks";
import { TrackArrow } from "@/components/support/GivingTrackChoice";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import { defaultIndividualAmount, gapOfTarget, individualPresets } from "@/lib/support-amounts";
import {
  createPledge,
  type SupportCatalog,
  type SupportKind,
  type TargetType,
} from "@/lib/support.functions";
import { PledgeReceipt } from "@/components/support/PledgeReceipt";
import type { PayChoice, PayRoutePanel } from "@/components/payments/PayRoutePanel";
import type { RoutesState } from "@/lib/support-routes-state";
import { localDefaultAmount, localPresets } from "@/lib/local-presets";
import { DedicationLine } from "@/components/support/DedicationLine";
import { DedicationSlot } from "@/components/support/DedicationSlot";
import { SupportSheetBody, type SheetTarget } from "@/components/support/SupportSheetBody";
import type { GiftRelation } from "@/lib/gift-dedication";
import { trialSlots } from "@/lib/trial-slots";
import type { LevelChoice } from "@/components/support/FundLevelPicker";
import { FUND_COPY, levelOfTarget } from "@/lib/fund-levels";
import { keepCurrency, useSheetEngine } from "@/components/support/sheet-engine";
import { cn } from "@/lib/utils";

/** من التجربة إن وُجدت (`@/lib/trial-slots`) */
const ProposalOffer = trialSlots?.ProposalOffer;

const COPY = defineCopy("components/support/SupportSheet", {
  ar: {
    whom: "إلى من؟",
    level: "المستوى",
    thisCountry: "هذه الدولة",
    aChild: "طفلٌ بعينه",
    toHall: "شاهد هذا المكان في قاعة الأثر",
    toDirectory: "اختر من الدليل",
    toChildren: "أطفالٌ ينتظرون كافلاً هنا",
    thisRegion: "هذه المنطقة",
    children: (n: number) => `${n} طفل`,
    kind: "نوع الدعم",
    amount: "المبلغ الشهري",
    amountOnce: "المبلغ، دفعة واحدة",
    fromGap: (g: string) => `الحاجة غير المغطّاة هنا ${g}`,
    rest: "سدّ المتبقّي",
    other: "مبلغ آخر",
    note: "ملاحظة (اختياري)",
    confirm: (a: string, place: string) => `سجّل دعمي ${forPlaceAr(place)} بمبلغ ${a}`,
    confirmGeneral: (a: string) => `سجّل دعمي بمبلغ ${a}، عامّ بتقدير الندوة`,
    insteadOfPay: (a: string, place: string) =>
      `سجّل تعهّداً شهرياً ${forPlaceAr(place)} بمبلغ ${a}`,
    insteadOfPayGeneral: (a: string) => `سجّل تعهّداً شهرياً بمبلغ ${a}، عامّ بتقدير الندوة`,
    payNow: (a: string, place: string) => `ادعم ${place} بمبلغ ${a}`,
    payGeneral: (a: string) => `ادعم بمبلغ ${a}، عامّ بتقدير الندوة`,
    noAccount: "لا حاجة لحساب. ستصلك رسالة إيصال، ويمكنك التسجيل بعدها لترى أثرك.",
    once: "دفعةٌ واحدة عبر صفحة دفعٍ آمنة.",
    onceMine: "تظهر في «أثري» حين تتأكّد.",
    monthlyNeedsAccount:
      "الكفالة المادية لطفلٍ بعينه، ولو دفعت بلا حساب: اختر طفلاً ينتظر كافلاً، ثم ادفع من صفحته لمرّة واحدة، أو شهرياً حين تتاح في بلدك طريقة دفعٍ شهرية. الدعم من هذه الورقة بلا حساب دفعةٌ واحدة.",
    haveAccount: "لديك حساب؟ ادخل ليُضاف دعمك إلى سجلّك",
    haveAccountTitle: "ادخل إلى حسابك",
    haveAccountHint: "تبقى هنا، ويبقى المبلغ الذي اخترته.",
    pledgeInstead: "سجّل دعمك تعهّداً بحسابك",
    pledgeNote: "يُسجَّل تعهّداً، ولا يُخصم شيء حتى يُفتح التحصيل الإلكتروني.",
    pledgeNoteOnly: "يُسجَّل تعهّداً، ولا يُخصم منك شيء.",
    payAgain: "أعد محاولة الدفع",
    belowMin: (m: string) => `أقلّ مبلغٍ للدفع الإلكتروني ${m}. زد المبلغ ثم أعد المحاولة.`,
    notOpen: "التحصيل الإلكتروني لم يُفتح بعد، ولا يُخصم منك شيءٌ الآن.",
    placeNotOpen: "الدعم في هذه الدولة لم يُفتح للتحصيل بعد، ولا يُخصم منك شيءٌ الآن.",
    noMethod: "لا طريقة دفعٍ إلكتروني متاحة لهذا المبلغ والعملة الآن.",
    amountOut: "طرق الدفع هنا لا تقبل هذا المبلغ الآن. غيّره لتدفع، أو سجّله تعهّداً.",
    otherCurrency: "الدفع متاحٌ هنا بعملةٍ أخرى:",
    payIn: (c: string) => `الدفع بـ${c}`,
    routesFailed: "تعذّر تحميل طرق الدفع.",
    retry: "أعد المحاولة",
    pickOffice: "اختر المكتب الذي يذهب إليه دعمك.",
    noOffice: "لا مكتب نشطاً هنا بعد. اختر مستوىً آخر.",
    officesFailed: "تعذّر تحميل المكاتب. أعد المحاولة، أو اختر مستوىً آخر.",
    thanks: "شكراً لك",
    pledged: "سُجّل دعمك، وتتابعه من «بواباتي». لم يُفتح التحصيل بعد. عُد إلى هذه الصفحة لاحقًا.",
    pledgedOnly: "سُجّل دعمك تعهّداً، ولم يُخصم منك شيء. تتابعه من «بواباتي».",
    portals: "بواباتي",
    another: "دعمٌ آخر",
    failed: "تعذّر التسجيل.",
  },
  en: {
    whom: "For whom?",
    level: "Level",
    thisCountry: "This country",
    aChild: "One child",
    toHall: "See this place in the impact hall",
    toDirectory: "Choose from the directory",
    toChildren: "Children waiting for a sponsor here",
    thisRegion: "This region",
    children: pluralOf({ one: "{0} child", other: "{0} children" }),
    kind: "Kind of support",
    amount: "Monthly amount",
    amountOnce: "Amount, one payment",
    fromGap: (g: string) => `The uncovered need here is ${g}`,
    rest: "Cover the remaining need",
    other: "Other amount",
    note: "Note (optional)",
    confirm: (a: string, place: string) => `Record my support of ${a} for ${place}`,
    confirmGeneral: (a: string) => `Record my support of ${a}, at WAMY's discretion`,
    insteadOfPay: (a: string, place: string) => `Record a monthly pledge of ${a} for ${place}`,
    insteadOfPayGeneral: (a: string) => `Record a monthly pledge of ${a}, at WAMY's discretion`,
    payNow: (a: string, place: string) => `Support ${place} with ${a}`,
    payGeneral: (a: string) => `Support with ${a}, at WAMY's discretion`,
    noAccount:
      "No account needed. You'll get a receipt by email, and you can sign up afterwards to see your impact.",
    once: "A one-time payment on a secure checkout page.",
    onceMine: "It shows in “My impact” once it is confirmed.",
    monthlyNeedsAccount:
      "Financial sponsorship is for one specific child, even without an account: choose a child waiting for a sponsor, then pay from their page once, or monthly where a monthly payment method is available in your country. Support from this sheet without an account is a one-time payment.",
    haveAccount: "Have an account? Sign in to add this support to your record",
    haveAccountTitle: "Sign in to your account",
    haveAccountHint: "You stay here, and the amount you chose stays too.",
    pledgeInstead: "Record your support as a pledge with your account",
    pledgeNote: "Recorded as a pledge; nothing is charged until online collection opens.",
    pledgeNoteOnly: "Recorded as a pledge; nothing is charged.",
    payAgain: "Try paying again",
    belowMin: (m: string) => `Online payment starts at ${m}. Raise the amount and try again.`,
    notOpen: "Online collection has not opened yet, and nothing is charged now.",
    placeNotOpen: "Collection has not opened in this country yet, and nothing is charged now.",
    noMethod: "No online payment method is available for this amount and currency right now.",
    amountOut:
      "The payment methods here do not take this amount right now. Change it to pay, or record it as a pledge.",
    otherCurrency: "Payment here is in another currency:",
    payIn: (c: string) => `Pay in ${c}`,
    routesFailed: "Payment methods could not be loaded.",
    retry: "Try again",
    pickOffice: "Choose the office your support goes to.",
    noOffice: "No active office here yet. Choose another level.",
    officesFailed: "The offices could not be loaded. Try again, or choose another level.",
    thanks: "Thank you",
    pledged:
      "Your support is recorded. Follow it from “My portals”. Payments are not open yet. Please come back to this page later.",
    pledgedOnly:
      "Your support is recorded as a pledge, and nothing was charged. Follow it from “My portals”.",
    portals: "My portals",
    another: "Support again",
    failed: "It couldn't be recorded.",
  },
});

// مستوى الدعم وجملته تُحمَّل مع الورقة كسولاً، فلا تدخل حزمة الصفحات.
const LazyFundLevelPicker = lazy(() => import("@/components/support/FundLevelPicker"));

// «أدفع من» وطرق الدفع تُحمَّل حين تظهر فقط، فلا تثقل حزمة الصفحات الأخرى.
const LazyPayRoutePanel = lazy(() =>
  import("@/components/payments/PayRoutePanel").then((m) => ({ default: m.PayRoutePanel })),
);

/**
 * الفعل المنشغل يبقى عليه تركيز لوحة المفاتيح: `aria-disabled` بمظهر المعطّل نفسه، والدالّة ترفض
 * الضغطة الثانية. ويبقى الفأر يلمسه، وإلا نفذت الضغطة الثانية إلى ما خلفه وأخذت التركيز معها.
 * و`disabled` لما لا يُضغط أصلاً (مبلغٌ لا يُقبل، أو لا طريقة).
 */
const WHILE_BUSY =
  "aria-disabled:cursor-not-allowed aria-disabled:translate-y-0 aria-disabled:scale-100 aria-disabled:bg-none aria-disabled:bg-muted aria-disabled:text-muted-foreground aria-disabled:shadow-none";

type PanelStateHandler = NonNullable<ComponentProps<typeof PayRoutePanel>["onState"]>;

type Target = { type: TargetType; value: string; label: string; hint?: string };

/**
 * الدعم من داخل الخريطة: المكان مختارٌ باللمس، وهنا — في بطاقته — الهدف
 * والنوع والمبلغ والتأكيد. لا نموذج تحت الخريطة ولا خطواتٌ تُغادَر إليها.
 */
export function SupportSheet({
  ctx,
  catalog,
  stats,
  signedIn,
  presetKind,
  openedAt,
  routes = "unknown",
}: {
  ctx: MapActionContext;
  catalog: SupportCatalog | null;
  stats: MapStats;
  signedIn: boolean;
  presetKind?: SupportKind | undefined;
  openedAt: number;
  /** هل التحصيل مفتوح كما قرأته الصفحة (`routesStateOf`): الوعد بفتحه لحالٍ مغلقةٍ مؤكَّدة وحدها */
  routes?: RoutesState;
}) {
  const t = useCopy(COPY);
  const g = useGivingCopy();
  const fc = useCopy(FUND_COPY);
  const locale = useLocale();
  const mayPledge = useMayPledge();
  const submit = useServerFn(createPledge);
  const startGuest = useServerFn(startGuestCheckout);
  const startAccount = useServerFn(startAccountCheckout);
  const readOffices = useServerFn(getFundOffices);
  /** لا مكتب نشطاً في هذه الدولة، أو تعذّرت قراءة مكاتبها: يقوله الفعل بدل أن يطلب اختيار مكتب */
  const [offices, setOffices] = useState<"noOffice" | "officesFailed" | null>(null);
  const loadOffices = useCallback(
    async (country: string) => {
      try {
        const list = await readOffices({ data: { country } });
        setOffices(list.length ? null : "noOffice");
        return list;
      } catch (e) {
        setOffices("officesFailed");
        throw e;
      }
    },
    [readOffices],
  );
  /**
   * ردّ الخادم أنّ الدفع الإلكتروني غير متاح الآن (تعليقٌ أو طريقةٌ رُفعت أو عطل): يُعرض مسار
   * التعهّد، لهذه الطريقة والدولة والعملة وحدها، فتبديل أيٍّ منها، أو «أعد محاولة الدفع»،
   * يعيد زرّ الدفع.
   */
  const [refused, setRefused] = useState<string | null>(null);
  /** طريقة الدفع التي اختارها الداعم من طرق دولته؛ null = لا طريقة، فلا دفع. */
  const [payChoice, setPayChoice] = useState<PayChoice | null>(null);
  /**
   * حال لوحة الدفع. قبل أوّل تحميل يبقى الزرّ زرّ دفعٍ معطّلاً، فلا يومض زرّ التعهّد؛ وبعده
   * تبقى آخر حالٍ معروفة ريثما تُقرأ طرق مبلغٍ جديد، فلا يتبدّل الزرّ مع كلّ رقم.
   */
  const [panel, setPanel] = useState<{
    settled: boolean;
    loading: boolean;
    online: boolean;
    /** قُرئت الطرق فعلاً، لا أنّ قراءتها تعذّرت */
    read: boolean;
    country: string | null;
    /** العملة التي قُرئت طرقها */
    currency: string | null;
    retry: (() => void) | null;
  }>({
    settled: false,
    loading: true,
    online: false,
    read: false,
    country: null,
    currency: null,
    retry: null,
  });
  const onPanelState = useCallback<PanelStateHandler>(
    (s) =>
      setPanel((prev) =>
        s.loaded || s.failed
          ? {
              settled: true,
              loading: false,
              online: s.online,
              read: s.loaded,
              country: s.country,
              currency: s.currency,
              retry: s.retry,
            }
          : { ...prev, loading: true },
      ),
    [],
  );
  // عملات الطرق المنشورة لدولة الكافل (للضيف ولصاحب الحساب)، وعملة بلده إن وُجدت.
  const [routeCur, setRouteCur] = useState<{ list: string[]; suggested: string | null }>({
    list: [],
    suggested: null,
  });
  const onRouteCurrencies = useCallback((list: string[], suggested: string | null) => {
    setRouteCur((prev) =>
      prev.suggested === suggested && prev.list.join() === list.join() ? prev : { list, suggested },
    );
  }, []);
  // لمس الكافل المبلغ يثبّت عملته: لا تتبدّل العملة تحته بعد أن كتب رقمه.
  const [amountTouched, setAmountTouched] = useState(false);

  // الأهداف الممكنة في هذا المكان: المنطقة أو الدولة أوّلاً، ثم مجموعاتها ومؤسّساتها.
  const targets = useMemo<Target[]>(() => {
    const out: Target[] = [];
    const regionValue = ctx.regionValue ?? ctx.regionName;
    if (regionValue) out.push({ type: "region", value: regionValue, label: t.thisRegion });
    out.push({ type: "country", value: ctx.code, label: t.thisCountry });
    const here = (r: string | null) =>
      !regionValue || !r || normalize(r) === normalize(regionValue);
    for (const g of catalog?.groups ?? []) {
      if (g.country === ctx.code && here(g.region))
        out.push({
          type: "group",
          value: g.id,
          label: g.name,
          ...(g.children == null ? {} : { hint: t.children(g.children) }),
        });
    }
    for (const i of catalog?.institutions ?? []) {
      if (i.country === ctx.code && here(i.region))
        out.push({
          type: "institution",
          value: i.id,
          label: i.name,
          ...(i.kind ? { hint: i.kind } : {}),
        });
    }
    // طفلٌ بعينه: يُختار من الدليل في هذا المكان، ثم يُدعم من صفحته بالأنواع الثلاثة.
    out.push({ type: "orphan", value: "", label: t.aChild });
    return out;
  }, [ctx.code, ctx.regionValue, ctx.regionName, catalog, t]);

  const fallbackTarget: Target = { type: "country", value: ctx.code, label: t.thisCountry };
  const [target, setTarget] = useState<Target>(() => targets[0] ?? fallbackTarget);
  useEffect(() => {
    setTarget(
      (previous) =>
        targets.find((x) => x.type === previous.type && x.value === previous.value) ??
        targets[0] ??
        previous,
    );
  }, [targets]);

  // مستوى الدعم فوق هدف «دولة»: الدولة عامّة افتراضاً، أو مكتبٌ فيها، أو عامّ بتقدير الندوة.
  const [levelChoice, setLevelChoice] = useState<LevelChoice>({ level: "country", office: null });
  const countryLevel = target.type === "country" ? levelChoice.level : null;
  const levelArgs =
    countryLevel && countryLevel !== "country"
      ? {
          fundLevel: countryLevel,
          ...(countryLevel === "office" && levelChoice.office
            ? { fundOffice: levelChoice.office.id }
            : {}),
        }
      : {};
  // «مكتب» بلا مكتبٍ مختار لا يُرسل: لا يُسجَّل مستوىً لم يكتمل.
  const levelIncomplete = countryLevel === "office" && !levelChoice.office;
  const levelLabel = (() => {
    const l = levelOfTarget(target.type);
    if (!l) return null;
    return target.type === "country" ? levelChoice.level : l;
  })();

  const gap = useMemo(
    () =>
      gapOfTarget({
        targetType:
          target.type === "group" || target.type === "institution" ? "region" : target.type,
        target: ctx.regionValue ?? ctx.regionName ?? "",
        country: ctx.code,
        stats,
      }),
    [target.type, ctx.code, ctx.regionValue, ctx.regionName, stats],
  );
  // عملة التعهّد: عملة الفجوة (أو عملة تشغيل الدولة) افتراضاً، والعملة الموحّدة
  // بجانبها. التعهّد يُسجَّل بالعملة المختارة كما كُتب مبلغه، بلا تحويل.
  // ومع طرق الدفع: عملة بلد الكافل وعملات طرق دولته تُضاف خياراً صريحاً، لا تحويلاً.
  const payList = useMemo(() => {
    const base = payableOptions(ctx.code, gap?.currency);
    const extra = routeCur.list
      .filter((c) => !base.some((b) => b.currency === c))
      .map((c) => ({ currency: c, kind: "payer" as const }));
    return [...base, ...extra];
  }, [ctx.code, gap?.currency, routeCur.list]);
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  // عملة بلد الكافل افتراضاً إن حصّلت بها طريقةٌ منشورة لدولته، ما لم يختر عملةً أو يكتب مبلغاً.
  const autoCurrency = !amountTouched && routeCur.suggested ? routeCur.suggested : null;
  const currency = keepCurrency(payList, chosenCurrency ?? autoCurrency);
  // صاحب الحساب يدفع كالضيف ما دامت لدولته طريقةٌ إلكترونية منشورة، ولو بعملةٍ أخرى تعرضها
  // اللوحة بضغطة. والتعهّد حين لا طريقة لهذا المبلغ والعملة، أو تعذّرت قراءتها، أو ردّ الخادم بذلك.
  const paysInOther = routeCur.list.length > 0 && !routeCur.list.includes(currency);
  const choiceKey = payChoice
    ? [payChoice.provider, payChoice.method, payChoice.shownCountry, currency].join(":")
    : null;
  // بلا طريقةٍ مختارة لحظة قراءة مبلغٍ جديد يبقى الردّ قائماً، فلا يومض زرّ الدفع.
  const unavailable = refused !== null && (choiceKey === null || choiceKey === refused);
  // دولة شبكةٍ لم يُفتح تحصيلها: تعهّد صاحب الحساب كما كان، بلا لوحة دفعٍ يرفضها الخادم.
  const payable = catalog?.countries.find((c) => c.code === ctx.code)?.payable !== false;
  // عملةٌ بُدّلت إلى عملة طريقةٍ منشورة: طريقها يُقرأ الآن، فحال العملة السابقة لا تقول «لا طريقة».
  const switching = panel.currency !== currency && routeCur.list.includes(currency);
  const noRoute = panel.settled && !panel.online && !paysInOther && !switching;
  const pledging = signedIn && (!payable || unavailable || noRoute);
  // والزائر بلا طريقٍ لدفعه: فعله الدخول لتسجيل التعهّد، لا زرّ دفعٍ معطّلٌ أو يرفضه الخادم.
  const guestPledges = !signedIn && (!payable || (noRoute && panel.read));
  // تعهّدٌ حلّ محلّ دفعةٍ واحدة كانت معروضة: المبلغ نفسه صار شهرياً، فيقوله الزرّ.
  const insteadOfPay = pledging && (unavailable || routeCur.list.length > 0);
  // الوعد بفتح التحصيل حين لا طريق منشوراً، كما قرأت الصفحة واللوحة معاً؛ وما عداه بلا وعد.
  const notOpenYet =
    routes === "closed" && panel.read && routeCur.list.length === 0 && !unavailable;
  /** عملةٌ جاءت من طرق دولة الداعم، لا من عملة الهدف ولا الموحّدة */
  const payerOnly = payList.find((p) => p.currency === currency)?.kind === "payer";
  const payerCurrency = payerOnly || currency === routeCur.suggested;
  const localSet = payerCurrency ? localPresets(currency) : null;
  // مبالغ فرد (UX-11): 25/50/100 و«سدّ المتبقّي» — لا كسور فجوةٍ جماعية.
  // «سدّ المتبقّي» بعملة الفجوة وحدها: لا يُعرض رقمها بعملةٍ أخرى بلا تحويل.
  // بعملة بلد الكافل: أرقامٌ مستديرة بعملته (250/500/1000 جنيه)، لا أرقام الدولار.
  const presets = localSet
    ? localSet.map((value) => ({ kind: "fixed" as const, value }))
    : individualPresets(gap);
  const suggested = presets
    .filter((p) => p.kind !== "rest" || currency === gap?.currency)
    .map((p) => ({
      key: `${p.kind}:${p.value}`,
      label: p.kind === "rest" ? t.rest : formatMoney(p.value, currency, locale),
      sub: p.kind === "rest" ? formatMoney(p.value, currency, locale) : null,
      value: p.value,
    }));
  // آخر ما أكّده الداعم يُقرأ بعد التركيب، فيصير افتراضاً ما لم يلمس المبلغ أو العملة.
  const [lastGift, setLastGift] = useState<LastGift | null>(null);
  useEffect(() => {
    const saved = readLastGift();
    if (!saved) return;
    setLastGift(saved);
    setChosenCurrency((c) => c ?? saved.currency);
  }, []);
  const suggestedDefault =
    lastGift && lastGift.currency === currency
      ? lastGift.amount
      : ((payerCurrency ? localDefaultAmount(currency) : null) ?? defaultIndividualAmount(gap));
  const { kind, setKind, track, chooseTrack, amount, chooseAmount } = useSheetEngine({
    presetKind,
    suggestedAmount: suggestedDefault,
  });
  // المؤسّسة لا تأخذ «بناء الأهلية» (قيدٌ في القاعدة).
  useEffect(() => {
    if (target.type === "institution" && kind === "qualification") setKind("in_kind");
  }, [target.type, kind, setKind]);
  /* مقترح الوضع التجريبي الذي ضغط الزائر «استعمله»: يُخفى حين يُسجَّل التعهّد الحقيقي فعلاً */
  const usedProposal = useRef<string | null>(null);
  const [note, setNote] = useState("");
  /** «عمّن هذا العطاء؟»: null = «عنّي»، فلا يُرسل شيء */
  const [dedication, setDedication] = useState<GiftRelation | null>(null);
  const [busy, setBusy] = useState(false);
  // «أعد محاولة الدفع» يرحل بضغطته: ينتقل تركيزه إلى الفعل الذي أعاده، لا إلى أوّل الصفحة.
  const actRef = useRef<HTMLButtonElement>(null);
  const [payAgains, setPayAgains] = useState(0);
  useEffect(() => {
    if (payAgains) actRef.current?.focus();
  }, [payAgains]);
  /** «دعمٌ آخر» أعاد النموذج: يبدأ التركيز من أوّل اختيارٍ فيه */
  const [again, setAgain] = useState(false);
  // العودة بزرّ الرجوع من صفحة المزوّد تعيد الصفحة كما تُركت، وفعلها منشغلٌ بدفعٍ انتهى أمره.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const back = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const [result, setResult] = useState<{
    ok: boolean;
    text: string;
    id?: string;
    at?: Date;
    /** ما حُفظ من «عمّن هذا العطاء؟»، أو أنّه اختير ولم يُحفظ */
    dedication?: GiftRelation | "lost" | null;
    /** لا يُصلحه تغيير الاختيار (تعليقٌ أو عطل): يبقى ما بقي التعهّد مكان الدفع */
    stands?: boolean;
  } | null>(null);
  // سبب الرفض يخصّ ما رُفض: تغييرُ شيءٍ منه يرفعه، فلا يناقض الفعل الذي تحته.
  const asked = [
    kind,
    target.type,
    target.value,
    countryLevel,
    levelChoice.office?.id,
    amount,
    currency,
    choiceKey,
  ].join("|");
  const refusalStands = signedIn && unavailable;
  useEffect(
    () => setResult((r) => (r && !r.ok && !(r.stands && refusalStands) ? null : r)),
    [asked, refusalStands],
  );
  // بعد التسجيل تقصر الورقة إلى الشكر: يُعاد أوّلها إلى العين والتركيز، ولو ضُغط الفعل من آخرها.
  const recorded = result?.ok === true;
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = doneRef.current;
    if (!recorded || !el) return;
    el.closest("[data-sheet-scroll]")?.scrollTo({ top: 0 });
    el.scrollIntoView({ block: "nearest" });
    el.focus({ preventScroll: true });
  }, [recorded]);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await submit({
        data: {
          kind,
          targetType: target.type,
          target: target.value,
          amount,
          country: ctx.code,
          note: note || undefined,
          currency,
          // عملة طريقةٍ منشورة لدولة الداعم وحدها: القاعدة تقبلها حين تعرف دولته.
          ...(payerOnly && panel.country ? { payerCountry: panel.country } : {}),
          elapsed: Math.min(86_400, Math.round((Date.now() - openedAt) / 1000)),
          ...levelArgs,
          ...(dedication ? { dedication } : {}),
        },
      });
      if (res.ok) saveLastGift({ amount, currency });
      if (res.ok && usedProposal.current) trialSlots?.dismissProposal(usedProposal.current);
      setResult(
        res.ok
          ? {
              ok: true,
              text: notOpenYet ? t.pledged : t.pledgedOnly,
              id: res.id ?? undefined,
              at: new Date(),
              dedication: dedication && ((res.dedication ?? null) || "lost"),
            }
          : { ok: false, text: (await refusalText(res, locale)) ?? t.failed },
      );
    } catch {
      // now also runs straight after the in-place sign-in: a failure must show, not freeze the button
      setResult({ ok: false, text: t.failed });
    } finally {
      setBusy(false);
    }
  }

  /**
   * الدفع أوّلاً: الضيف بلا تسجيل، وصاحب الحساب بجلسته (تُربط الدفعة به لحظة تأكيدها)، وكلاهما
   * إلى صفحة المزوّد مباشرةً. رمز الإيصال يبقى في هذا المتصفّح (تخزين الجلسة) حتى صفحة
   * الشكر، فلا يمرّ بالمزوّد ولا برابط العودة.
   */
  async function payNow() {
    // لا دفع بطريقةٍ لم تُعرض: بلا طريقةٍ مختارة لا يبدأ شيء.
    if (busy || target.type === "orphan" || !payChoice || levelIncomplete) return;
    if (amount < GUEST_AMOUNT_MIN) {
      setResult({ ok: false, text: t.belowMin(formatMoney(GUEST_AMOUNT_MIN, currency, locale)) });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await (signedIn ? startAccount : startGuest)({
        data: {
          kind,
          targetType: target.type,
          target: target.value,
          amount,
          currency,
          country: ctx.code,
          device: deviceId(),
          provider: payChoice.provider,
          method: payChoice.method,
          payerCountry: payChoice.payerCountry,
          shownCountry: payChoice.shownCountry ?? null,
          shownQuote: payChoice.shownQuote ?? null,
          ...levelArgs,
          ...(dedication ? { dedication } : {}),
        },
      });
      if (!res.ok) {
        const text = (await refusalText(res, locale)) ?? t.failed;
        setRefused(res.unavailable ? choiceKey : null);
        setResult({ ok: false, text, stands: res.unavailable === true });
        setBusy(false);
        return;
      }
      try {
        window.sessionStorage.setItem(claimStorageKey(res.guestId), res.token);
      } catch {
        // تخزينٌ محجوب: الدفع يمضي، والربط لاحقاً من رابط البريد.
      }
      saveLastGift({ amount, currency });
      window.location.assign(res.checkoutUrl);
    } catch {
      // عطلٌ لا جواب له: يُفتح لصاحب الحساب تعهّده، ومعه إعادة المحاولة
      if (signedIn) setRefused(choiceKey);
      setResult({ ok: false, text: t.failed, stands: true });
      setBusy(false);
    }
  }

  if (result?.ok) {
    return (
      <div ref={doneRef} tabIndex={-1} data-pledge-done className="text-center outline-none">
        <CelebrateMark className="mx-auto size-12" />
        <p role="status" className="celebrate-text mt-3 font-serif text-xl font-bold text-primary">
          {t.thanks}
        </p>
        <p className="celebrate-text mt-1 text-sm leading-6 text-muted-foreground">{result.text}</p>
        <DedicationLine relation={result.dedication} className="celebrate-text mt-1" />
        <PledgeReceipt
          compact
          className="celebrate-text mt-3"
          rows={[
            [t.whom, target.label],
            ...(levelLabel
              ? [
                  [
                    t.level,
                    levelLabel === "office" && levelChoice.office
                      ? `${fc.level.office}: ${levelChoice.office.name}`
                      : fc.level[levelLabel],
                  ] as [string, string],
                ]
              : []),
            [
              t.kind,
              kind === "qualification" ? g.tracks.qualification.name : g.tracks.in_kind.name,
            ],
            [t.amount, formatMoney(amount, currency, locale)],
          ]}
          id={result.id}
          at={result.at}
        />
        <div className="mt-3 flex justify-center gap-2">
          <Button asChild size="sm">
            <Link to="/workspaces">{t.portals}</Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setAgain(true);
              setResult(null);
              // تخصّ العطاء الذي سُجّل وحده، فلا تنتقل بصمتٍ إلى غيره
              setDedication(null);
            }}
            data-again
          >
            {t.another}
          </Button>
        </div>
        <a
          href={`/hall?live=1&c=${ctx.code}`}
          data-to-hall
          className="mt-2 inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
        >
          {t.toHall}
        </a>
      </div>
    );
  }

  // الدليل مرشَّحاً بهذا المكان: الدولة والمنطقة، أو المجموعة، ومن ينتظر كافلاً أوّلاً.
  const directory = (
    <Button asChild size="lg" className="w-full">
      <Link
        to="/orphans"
        search={{
          ...(target.type === "group"
            ? { group: target.value }
            : {
                ...(ctx.countryValue ? { country: ctx.countryValue } : {}),
                ...(ctx.regionValue ? { region: ctx.regionValue } : {}),
              }),
          funding: "open",
        }}
      >
        {target.type === "orphan" ? t.toDirectory : t.toChildren}
        <TrackArrow />
      </Link>
    </Button>
  );
  const whom = target.type === "orphan" ? (ctx.regionName ?? t.thisCountry) : target.label;
  // الزرّ يسمّي الوجهة: المنطقة أو المجموعة أو المؤسّسة أو المكتب باسمه، وإلا الدولة.
  const general = levelLabel === "wamy_general";
  const place =
    target.type === "region"
      ? (ctx.regionName ?? target.value)
      : target.type === "group" || target.type === "institution"
        ? target.label
        : levelLabel === "office" && levelChoice.office
          ? levelChoice.office.name
          : countryName(ctx.code, locale);
  const money = formatMoney(amount, currency, locale);

  // لِمَ ينتظر الفعل، أو لِمَ هو تعهّدٌ لا دفع: يُقال فوقه حيث يُرى، لا في آخر النموذج وحده.
  const why = guestPledges
    ? !payable
      ? "placeNotOpen"
      : notOpenYet
        ? "notOpen"
        : routeCur.list.includes(currency)
          ? "amountOut"
          : "noMethod"
    : levelIncomplete
      ? (offices ?? "pickOffice")
      : payable && panel.settled && !panel.read
        ? "routesFailed"
        : payable && panel.settled && paysInOther && !payChoice
          ? "otherCurrency"
          : null;
  const ctaNote = why && (
    <div className="flex flex-wrap items-center gap-x-3">
      <p role="status">{t[why]}</p>
      {why === "routesFailed" && panel.retry && (
        <button
          type="button"
          onClick={panel.retry}
          disabled={panel.loading}
          className="inline-flex min-h-11 items-center gap-1.5 font-bold text-primary underline-offset-4 hover:underline"
          data-routes-retry
        >
          {panel.loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          {t.retry}
        </button>
      )}
      {why === "otherCurrency" && (
        <div className="-mx-1 flex max-w-full gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
          {routeCur.list.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setChosenCurrency(c)}
              className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-border px-3 font-bold text-primary"
              data-pay-in={c}
            >
              {t.payIn(c)}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const key = (x: Target) => `${x.type}:${x.value}`;
  const sheetTargets: SheetTarget[] = targets.map((x) => ({
    key: key(x),
    label: x.label,
    ...(x.hint ? { hint: x.hint } : {}),
    ...(x.type === "orphan" ? { pickChild: true } : {}),
    scope: x.type,
  }));

  return (
    <SupportSheetBody
      startFocus={again}
      lead={
        /* من الوضع التجريبي، لهذه الدولة وحدها: لا يُطبَّق إلا بضغطة، فتُعدّ تعديلاً من الزائر */
        ProposalOffer && (
          <ProposalOffer
            tracks={["qualification", "in_kind"]}
            co={ctx.code}
            sameCountryOnly
            usable={(p) =>
              payList.some((o) => o.currency === p.currency) &&
              !(target.type === "institution" && p.track === "qualification")
            }
            onUse={(p) => {
              if (p.track !== "sponsorship") {
                chooseTrack(p.track);
              }
              setChosenCurrency(p.currency);
              chooseAmount(p.amount);
              usedProposal.current = p.id;
            }}
          />
        )
      }
      targets={sheetTargets}
      target={sheetTargets.find((x) => x.key === key(target)) ?? sheetTargets[0]!}
      onTarget={(x) => {
        const next = targets.find((y) => key(y) === x.key);
        if (next) setTarget(next);
      }}
      afterTargets={
        levelLabel && (
          <Suspense fallback={null}>
            <LazyFundLevelPicker
              level={levelOfTarget(target.type)!}
              country={ctx.code}
              value={levelChoice}
              onChange={setLevelChoice}
              loadOffices={loadOffices}
            />
          </Suspense>
        )
      }
      track={track}
      onTrack={chooseTrack}
      trackDisabled={(k) => k === "qualification" && target.type === "institution"}
      monthly={
        signedIn ? (
          directory
        ) : (
          <div className="space-y-2">
            <p className="text-xs leading-5 text-muted-foreground" data-guest-monthly-note>
              {t.monthlyNeedsAccount}
            </p>
            {directory}
          </div>
        )
      }
      childPick={directory}
      monthlyWhom={whom}
      payList={payList}
      currency={currency}
      onCurrency={setChosenCurrency}
      amountTitle={pledging || guestPledges ? undefined : t.amountOnce}
      amountLegend={
        gap && (
          <span className="ms-1">({t.fromGap(formatMoney(gap.gap, gap.currency, locale))})</span>
        )
      }
      amounts={suggested}
      amount={amount}
      onAmount={(v: number) => {
        setAmountTouched(true);
        chooseAmount(v);
      }}
      extra={
        <>
          {/* لا يُسأل عمّا لا يُرسل الآن: من يدخل ليسجّل تعهّداً يختاره بعد دخوله، ومن لم تُقرأ له
              طرق الدفع لا يُذكر له إيصال */}
          {mayPledge && !guestPledges && (pledging || why !== "routesFailed") && (
            <DedicationSlot value={dedication} onChange={setDedication} />
          )}
          {/* الملاحظة تُحفظ مع التعهّد وحده، فلا تُعرض لمن يدفع. */}
          {pledging && (
            <details className="text-sm">
              <summary className="cursor-pointer text-xs text-muted-foreground">{t.note}</summary>
              <Textarea
                rows={2}
                className="mt-2"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </details>
          )}
        </>
      }
      confirm={
        <>
          {!mayPledge ? (
            <SupporterModeGate>{null}</SupporterModeGate>
          ) : !payable ? null : (
            // pay first, never blocked by sign-in: the provider collects the email. The same panel
            // serves the signed-in donor: one payment, online only (`audience="guest"`: no manual)
            <Suspense fallback={null}>
              <LazyPayRoutePanel
                amount={amount}
                currency={currency}
                // دفعةٌ واحدة فقط، كما يتحقّق الخادم (`recurring: false`).
                recurring={false}
                audience="guest"
                charging={!pledging}
                explained={why !== null}
                onMethod={setPayChoice}
                onState={onPanelState}
                onCurrencies={onRouteCurrencies}
                // حين يقدّمها السبب فوق الفعل لا تُكرَّر في اللوحة
                {...(why === "otherCurrency" ? {} : { onCurrency: setChosenCurrency })}
              />
            </Suspense>
          )}
          {/* سبب الرفض فوق الزرّ لا تحته: على الهاتف يُطوى ما تحته، والزرّ قد تغيّر */}
          {result && !result.ok && (
            <p role="alert" className="text-sm text-destructive">
              {result.text}
            </p>
          )}
        </>
      }
      ctaNote={ctaNote}
      cta={(blocked) =>
        !mayPledge ? null : guestPledges ? (
          <AuthDialog
            title={t.haveAccountTitle}
            hint={t.haveAccountHint}
            trigger={(open) => (
              <Button
                size="lg"
                className="h-auto min-h-12 w-full py-2 whitespace-normal"
                disabled={blocked}
                onClick={open}
                data-guest-pledge
              >
                {t.pledgeInstead}
              </Button>
            )}
          />
        ) : pledging ? (
          <Button
            size="lg"
            ref={actRef}
            className={cn("h-auto min-h-12 w-full py-2 whitespace-normal", WHILE_BUSY)}
            disabled={blocked || (payable && panel.loading) || levelIncomplete}
            aria-disabled={busy || undefined}
            onClick={confirm}
            data-pledge
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {insteadOfPay
              ? general
                ? t.insteadOfPayGeneral(money)
                : t.insteadOfPay(money, place)
              : general
                ? t.confirmGeneral(money)
                : t.confirm(money, place)}
          </Button>
        ) : (
          <Button
            size="lg"
            ref={actRef}
            className={cn("h-auto min-h-12 w-full py-2 whitespace-normal", WHILE_BUSY)}
            disabled={blocked || !payChoice || levelIncomplete}
            aria-disabled={busy || undefined}
            onClick={payNow}
            data-guest-pay={signedIn ? undefined : true}
            data-account-pay={signedIn ? true : undefined}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {general ? t.payGeneral(money) : t.payNow(money, place)}
          </Button>
        )
      }
      footnote={
        guestPledges ? (
          <p className="text-xs leading-5 text-muted-foreground">
            {notOpenYet ? t.pledgeNote : t.pledgeNoteOnly}
          </p>
        ) : pledging ? (
          <div>
            <p className="text-xs leading-5 text-muted-foreground">
              {notOpenYet ? t.pledgeNote : t.pledgeNoteOnly}
            </p>
            {payable && unavailable && payChoice && (
              <button
                type="button"
                onClick={() => {
                  setRefused(null);
                  setResult(null);
                  setPayAgains((n) => n + 1);
                }}
                className="inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
                data-pay-again
              >
                {t.payAgain}
              </button>
            )}
          </div>
        ) : signedIn ? (
          <p className="text-xs leading-5 text-muted-foreground">
            {t.once} {t.onceMine}
          </p>
        ) : (
          <div className="space-y-2">
            {/* لا يُوعَد بإيصالٍ وطرق الدفع لم تُقرأ */}
            {why !== "routesFailed" && (
              <p className="text-xs leading-5 text-muted-foreground">
                {t.noAccount} {t.once}
              </p>
            )}
            <AuthDialog
              title={t.haveAccountTitle}
              hint={t.haveAccountHint}
              trigger={(open) => (
                <button
                  type="button"
                  onClick={open}
                  className="inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
                >
                  {unavailable || why === "routesFailed" ? t.pledgeInstead : t.haveAccount}
                </button>
              )}
            />
          </div>
        )
      }
    />
  );
}
