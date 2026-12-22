import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

import { AuthDialog } from "@/components/auth/AuthDialog";
import { SupporterModeGate, useMayPledge } from "@/components/SupporterModeGate";
import { CelebrateMark } from "@/components/kit/Celebrate";
import type { MapActionContext } from "@/components/map/WorldMap";
import type { MapStats } from "@/components/map/demo-stats";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { normalize } from "@/lib/countries";
import { payableOptions } from "@/lib/currency";
import { readLastGift, saveLastGift, type LastGift } from "@/lib/last-gift";
import { claimStorageKey } from "@/lib/claim-token";
import { deviceId } from "@/lib/device-id";
import { startGuestCheckout } from "@/lib/guest-checkout.functions";
import { getFundOffices } from "@/lib/fund-offices.functions";
import { formatMoney } from "@/lib/format";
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
import type { PayChoice } from "@/components/payments/PayRoutePanel";
import { localDefaultAmount, localPresets } from "@/lib/local-presets";
import { SupportSheetBody, type SheetTarget } from "@/components/support/SupportSheetBody";
import { trialSlots } from "@/lib/trial-slots";
import type { LevelChoice } from "@/components/support/FundLevelPicker";
import { FUND_COPY, levelOfTarget } from "@/lib/fund-levels";
import { keepCurrency, useSheetEngine } from "@/components/support/sheet-engine";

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
    fromGap: (g: string) => `الحاجة غير المغطّاة هنا ${g}`,
    rest: "سدّ المتبقّي",
    other: "مبلغ آخر",
    note: "ملاحظة (اختياري)",
    confirm: (a: string) => `سجّل دعمي بمبلغ ${a}`,
    payNow: (a: string) => `ادعم الآن بمبلغ ${a}`,
    noAccount: "لا حاجة لحساب. ستصلك رسالة إيصال، ويمكنك التسجيل بعدها لترى أثرك.",
    once: "دفعةٌ واحدة عبر صفحة دفعٍ آمنة.",
    monthlyNeedsAccount:
      "الكفالة المادية لطفلٍ بعينه، ولو دفعت بلا حساب: اختر طفلاً ينتظر كافلاً، ثم ادفع من صفحته لمرّة واحدة، أو شهرياً حين تتاح في بلدك طريقة دفعٍ شهرية. الدعم من هذه الورقة بلا حساب دفعةٌ واحدة.",
    haveAccount: "لديك حساب؟ ادخل ليُضاف دعمك إلى سجلّك",
    haveAccountTitle: "ادخل إلى حسابك",
    haveAccountHint: "تبقى هنا، ويبقى المبلغ الذي اخترته.",
    pledgeInstead: "سجّل دعمك تعهّداً بحسابك",
    pledgeNote: "يُسجَّل تعهّداً، ولا يُخصم شيء حتى يُفتح التحصيل الإلكتروني.",
    thanks: "شكراً لك",
    pledged: "سُجّل دعمك. سنُعلمك حين يُفتح التحصيل، وتتابعه من «بواباتي».",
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
    fromGap: (g: string) => `The uncovered need here is ${g}`,
    rest: "Cover the remaining need",
    other: "Other amount",
    note: "Note (optional)",
    confirm: (a: string) => `Record my support of ${a}`,
    payNow: (a: string) => `Support now with ${a}`,
    noAccount:
      "No account needed. You'll get a receipt by email, and you can sign up afterwards to see your impact.",
    once: "A one-time payment on a secure checkout page.",
    monthlyNeedsAccount:
      "Financial sponsorship is for one specific child, even without an account: choose a child waiting for a sponsor, then pay from their page once, or monthly where a monthly payment method is available in your country. Support from this sheet without an account is a one-time payment.",
    haveAccount: "Have an account? Sign in to add this support to your record",
    haveAccountTitle: "Sign in to your account",
    haveAccountHint: "You stay here, and the amount you chose stays too.",
    pledgeInstead: "Record your support as a pledge with your account",
    pledgeNote: "Recorded as a pledge; nothing is charged until online collection opens.",
    thanks: "Thank you",
    pledged:
      "Your support is recorded. We'll let you know when collection opens; follow it from “My portals”.",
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
}: {
  ctx: MapActionContext;
  catalog: SupportCatalog | null;
  stats: MapStats;
  signedIn: boolean;
  presetKind?: SupportKind | undefined;
  openedAt: number;
}) {
  const t = useCopy(COPY);
  const g = useGivingCopy();
  const fc = useCopy(FUND_COPY);
  const locale = useLocale();
  const mayPledge = useMayPledge();
  const submit = useServerFn(createPledge);
  const startGuest = useServerFn(startGuestCheckout);
  const readOffices = useServerFn(getFundOffices);
  const loadOffices = useCallback(
    (country: string) => readOffices({ data: { country } }),
    [readOffices],
  );
  /** الدفع الإلكتروني غير متاح للضيف الآن (تعليق أو تحويل يدوي): يُعرض مسار التعهّد. */
  const [guestUnavailable, setGuestUnavailable] = useState(false);
  /** طريقة الدفع التي اختارها الضيف من طرق دولته؛ null = مزوّد المنصّة الافتراضي. */
  const [payChoice, setPayChoice] = useState<PayChoice | null>(null);
  // عملات الطرق المنشورة لدولة الكافل (الضيف وحده يرى طرق الدفع)، وعملة بلده إن وُجدت.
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
    if (signedIn) return base;
    const extra = routeCur.list
      .filter((c) => !base.some((b) => b.currency === c))
      .map((c) => ({ currency: c, kind: "payer" as const }));
    return [...base, ...extra];
  }, [ctx.code, gap?.currency, signedIn, routeCur.list]);
  const [chosenCurrency, setChosenCurrency] = useState<string | null>(null);
  // عملة بلد الكافل افتراضاً إن حصّلت بها طريقةٌ منشورة لدولته، ما لم يختر عملةً أو يكتب مبلغاً.
  const autoCurrency =
    !signedIn && !amountTouched && routeCur.suggested ? routeCur.suggested : null;
  const currency = keepCurrency(payList, chosenCurrency ?? autoCurrency);
  const payerCurrency =
    payList.find((p) => p.currency === currency)?.kind === "payer" ||
    currency === routeCur.suggested;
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
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    text: string;
    id?: string;
    at?: Date;
  } | null>(null);

  async function confirm() {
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
          elapsed: Math.min(86_400, Math.round((Date.now() - openedAt) / 1000)),
          ...levelArgs,
        },
      });
      if (res.ok) saveLastGift({ amount, currency });
      if (res.ok && usedProposal.current) trialSlots?.dismissProposal(usedProposal.current);
      setResult(
        res.ok
          ? { ok: true, text: t.pledged, id: res.id ?? undefined, at: new Date() }
          : { ok: false, text: res.error ?? t.failed },
      );
    } catch {
      // now also runs straight after the in-place sign-in: a failure must show, not freeze the button
      setResult({ ok: false, text: t.failed });
    } finally {
      setBusy(false);
    }
  }

  /**
   * الضيف يدفع أوّلاً بلا تسجيل: إلى صفحة المزوّد مباشرةً، وهي تجمع البريد.
   * رمز المطالبة يبقى في هذا المتصفّح (تخزين الجلسة) حتى صفحة الشكر، فلا يمرّ
   * بالمزوّد ولا برابط العودة.
   */
  async function payAsGuest() {
    // لا دفع بطريقةٍ لم تُعرض: بلا طريقةٍ مختارة لا يبدأ شيء.
    if (target.type === "orphan" || !payChoice || levelIncomplete) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await startGuest({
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
        },
      });
      if (!res.ok) {
        setGuestUnavailable(Boolean(res.unavailable));
        setResult({ ok: false, text: res.error });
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
      setResult({ ok: false, text: t.failed });
      setBusy(false);
    }
  }

  if (result?.ok) {
    return (
      <div className="text-center">
        <CelebrateMark className="mx-auto size-12" />
        <p role="status" className="celebrate-text mt-3 font-serif text-xl font-bold text-primary">
          {t.thanks}
        </p>
        <p className="celebrate-text mt-1 text-sm leading-6 text-muted-foreground">{result.text}</p>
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
          <Button size="sm" variant="outline" onClick={() => setResult(null)}>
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
      amountLegend={
        gap && (
          <span className="ms-1 text-muted-foreground/80">
            ({t.fromGap(formatMoney(gap.gap, gap.currency, locale))})
          </span>
        )
      }
      amounts={suggested}
      amount={amount}
      onAmount={(v: number) => {
        setAmountTouched(true);
        chooseAmount(v);
      }}
      extra={
        <details className="text-sm">
          <summary className="cursor-pointer text-xs text-muted-foreground">{t.note}</summary>
          <Textarea
            rows={2}
            className="mt-2"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </details>
      }
      confirm={
        !mayPledge ? (
          <SupporterModeGate>{null}</SupporterModeGate>
        ) : signedIn ? null : (
          // pay first, never blocked by sign-in: the provider collects the email
          <Suspense fallback={null}>
            <LazyPayRoutePanel
              amount={amount}
              currency={currency}
              // الضيف يدفع مرّةً واحدة فقط، كما يتحقّق الخادم (`recurring: false`).
              recurring={false}
              audience="guest"
              onMethod={setPayChoice}
              onCurrencies={onRouteCurrencies}
              onCurrency={setChosenCurrency}
            />
          </Suspense>
        )
      }
      cta={
        !mayPledge ? null : signedIn ? (
          <Button
            size="lg"
            className="min-h-12 w-full whitespace-normal"
            disabled={busy || levelIncomplete}
            onClick={confirm}
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {t.confirm(formatMoney(amount, currency, locale))}
          </Button>
        ) : (
          <Button
            size="lg"
            className="min-h-12 w-full whitespace-normal"
            disabled={busy || !payChoice || levelIncomplete}
            onClick={payAsGuest}
            data-guest-pay
          >
            {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {t.payNow(formatMoney(amount, currency, locale))}
          </Button>
        )
      }
      footnote={
        signedIn ? (
          <p className="text-xs leading-5 text-muted-foreground">{t.pledgeNote}</p>
        ) : (
          <div className="space-y-2">
            <p className="text-xs leading-5 text-muted-foreground">
              {t.noAccount} {t.once}
            </p>
            <AuthDialog
              title={t.haveAccountTitle}
              hint={t.haveAccountHint}
              trigger={(open) => (
                <button
                  type="button"
                  onClick={open}
                  className="inline-flex min-h-11 items-center text-sm font-bold text-primary underline-offset-4 hover:underline"
                >
                  {guestUnavailable ? t.pledgeInstead : t.haveAccount}
                </button>
              )}
            />
          </div>
        )
      }
      after={
        result &&
        !result.ok && (
          <p role="alert" className="text-sm text-destructive">
            {result.text}
          </p>
        )
      }
    />
  );
}
