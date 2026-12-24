import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";

import { brandFor } from "@/config/brand";
import { countryName } from "@/lib/countries";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import { formatMoney } from "@/lib/format";
import { displayFor, rateDay, shownQuoteOf, type ShownQuote } from "@/lib/fx-display";
import { getFxQuote } from "@/lib/fx.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { getCheckoutOptions } from "@/lib/payment-routing.functions";
import { choosePayerCountry, readStoredPayerCountry, storePayerCountry } from "@/lib/payer-country";
import type { CheckoutOption } from "@/lib/payment-routes";

const COPY = defineCopy("components/payments/PayRoutePanel", {
  ar: {
    payFrom: "أدفع من",
    change: "تغيير",
    fromEdge: "حسب موقعك التقريبي",
    fromAccount: "من حسابك",
    anywhere: "بلدٌ آخر",
    best: "الأنسب لبلدك",
    others: "طرق أخرى",
    charge: (m: string, c: string) => `يُحصَّل ${m} بعملة ${c}.`,
    approx: (local: string, charge: string, c: string, day: string) =>
      `يُخصم ${charge} بعملة ${c}، أي ≈ ${local} بعملة بلدك بسعر ${day}، وقد يضيف بنكك رسوم تحويل.`,
    chargeOnly: (charge: string, c: string) =>
      `يُخصم ${charge} بعملة ${c}. لا نعرض مقابله بعملة بلدك لأن سعر الصرف غير محدَّث، وقد يضيف بنكك رسوم تحويل.`,
    none: "لا طريقة دفعٍ إلكتروني متاحة لهذا المبلغ والعملة الآن.",
    failed: "تعذّر تحميل طرق الدفع.",
    retry: "أعد المحاولة",
    methods: "طريقة الدفع",
    alsoIn: "طرقٌ أخرى تحصّل بعملةٍ غير عملة تعهّدك. اختر عملتها لتراها:",
    switchTo: (c: string) => `الدفع بـ${c}`,
    // لا تُعرض بالعربية: لغير قارئها وحده
    accountArabic: "صفحات حسابك بالعربية الآن.",
  },
  en: {
    payFrom: "Paying from",
    change: "Change",
    fromEdge: "based on your approximate location",
    fromAccount: "from your account",
    anywhere: "Another country",
    best: "Best for your country",
    others: "Other methods",
    charge: (m: string, c: string) => `You are charged ${m} in ${c}.`,
    approx: (local: string, charge: string, c: string, day: string) =>
      `${charge} charged in ${c}, about ≈ ${local} in your currency at the rate of ${day}. Your bank may add transfer fees.`,
    chargeOnly: (charge: string, c: string) =>
      `You are charged ${charge} in ${c}. We do not show it in your currency because the exchange rate is not current. Your bank may add transfer fees.`,
    none: "No online payment method is available for this amount and currency right now.",
    failed: "Payment methods could not be loaded.",
    retry: "Try again",
    methods: "Payment method",
    alsoIn: "Other methods charge in a different currency. Pick that currency to see them:",
    switchTo: (c: string) => `Pay in ${c}`,
    accountArabic:
      "Your account pages are in Arabic for now. The thanks page with your receipt is in English.",
  },
});

/** جدول العملات الكامل يُحمَّل عند فتح اللوحة وحدها، لا في حزم الصفحات الأخرى. */
const loadLocalCurrency = () => import("@/lib/local-currency");

/**
 * «أدفع من» وطرق الدفع المرتّبة لدولة الكافل. لا يغيّر المبلغ ولا العملة أبداً: يعرض
 * عملة التحصيل صريحة، ومعادلها المحلي بعلامة «≈» للعلم إن عُرف السعر. اختيار الطريقة
 * يُعاد إلى الورقة (`onMethod`)، والدفع نفسه يبقى زرّها.
 */
export type PayChoice = {
  provider: string;
  method: string;
  payerCountry: string | null;
  /** الدولة المعروضة في «أدفع من» (قد تكون اقتراح الحافة): الخادم لا يوجّه بالحافة إلا بها. */
  shownCountry?: string | null;
  /** المقابل المحلي المعروض بصفّ سعره، ليحفظه الخادم كما رآه الكافل. */
  shownQuote?: ShownQuote | null;
};

export function PayRoutePanel({
  amount,
  currency,
  recurring,
  onMethod,
  onCurrencies,
  onCurrency,
  onState,
  audience = "guest",
  ownerLine = true,
  charging = true,
  explained = false,
}: {
  /** «تذهب كفالتك إلى الندوة…»: التجربة لا تحصّل شيئاً فتمرّر false */
  ownerLine?: boolean;
  /** الورقة في مسار التعهّد: لا يُخصم شيء، فلا يُقال «يُحصَّل». */
  charging?: boolean;
  /** الورقة تقول فوق فعلها لِمَ لا طريقة هنا، فلا تكرّره اللوحة. */
  explained?: boolean;
  /**
   * حال اللوحة بعد التحميل: هل فيها إلكتروني أو يدوي. الصفحة تنتظرها قبل تفعيل الدفع.
   * `failed`: تعذّرت القراءة نفسها بعد إعادة المحاولة، فلا تنتظر الصفحة ما لن يصل؛ و`retry`
   * تعيدها. `country`: الدولة المعروضة في «أدفع من»، ولو لم تكن لها طريقة. `currency`: العملة
   * التي سُئل عنها.
   */
  onState?: (state: {
    loaded: boolean;
    online: boolean;
    manual: boolean;
    failed: boolean;
    country: string | null;
    currency: string;
    retry: () => void;
  }) => void;
  /** صاحب الحساب يرى التحويل اليدوي إن نُشر لدولته؛ الضيف لا يراه. */
  audience?: "guest" | "account";
  amount: number;
  currency: string;
  recurring: boolean;
  /** الطريقة المعروضة المختارة ودولة الكافل الصريحة: الخادم يعيد التحقّق منهما. */
  onMethod: (choice: PayChoice | null) => void;
  /** عملات الطرق المنشورة لدولة الكافل، وعملة بلده إن حصّلت بها طريقة. */
  onCurrencies?: (currencies: string[], suggested: string | null) => void;
  /** تبديل عملة التعهّد صراحةً لطرقٍ تحصّل بعملةٍ أخرى. */
  onCurrency?: (currency: string) => void;
}) {
  const t = useCopy(COPY);
  const locale = useLocale();
  // a trial session charges nothing, so the pay line never shows there, whichever sheet holds the
  // panel (the trial sheet, or the real /support sheet inside a demo session): owner decision
  const demo = useDemo();
  const payLine = ownerLine && !demo;
  const fetchOptions = useDataFn("payments.options", getCheckoutOptions);
  const [explicit, setExplicit] = useState<string | null>(null);
  const [stored, setStored] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => setStored(readStoredPayerCountry()), []);

  const key = useDataKey(["pay-options", audience, explicit, stored, amount, currency, recurring]);
  const {
    data,
    isError: failed,
    isPlaceholderData: rereading,
    refetch,
  } = useQuery({
    queryKey: key,
    queryFn: () =>
      fetchOptions({
        data: { country: explicit, stored, amount, currency, recurring, audience },
      }),
    staleTime: 60_000,
    enabled: amount > 0,
    // محاولةٌ ثانية ثم يُقال إنّها تعذّرت: الفعل ينتظر، فلا يطول انتظاره بلا سبب
    retry: 1,
    // طرق المبلغ السابق تبقى مكانها ريثما تُقرأ طرق الجديد، ولا يُختار منها شيءٌ له
    placeholderData: keepPreviousData,
  });
  const loaded = Boolean(data) && !rereading;
  const retry = useCallback(() => void refetch(), [refetch]);

  const all: CheckoutOption[] = useMemo(
    () => [...(data?.featured ?? []), ...(data?.others ?? [])],
    [data],
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const selected = all.find((o) => `${o.provider}:${o.method}` === chosen) ?? all[0] ?? null;
  const payerCountry = explicit ?? stored;
  const selProvider = loaded ? (selected?.provider ?? null) : null;
  const selMethod = loaded ? (selected?.method ?? null) : null;
  const { data: currencyTable } = useQuery({
    queryKey: ["local-currency-table"],
    queryFn: loadLocalCurrency,
    staleTime: Infinity,
  });
  const online = loaded && all.some((o) => o.provider !== "manual");
  const manual = loaded && all.some((o) => o.provider === "manual");
  const currencies = useMemo(() => data?.currencies ?? [], [data?.currencies]);
  const suggested = data?.suggestedCurrency ?? null;
  // ما تبني عليه الصفحة فعلها يُبلَّغ قبل الرسم: وإلا لبث زرّ الدفع لحظةً بالمبلغ الجديد وطريقة
  // المبلغ السابق. والثلاثة معاً، فلا تُرى حالٌ بلا عملاتها.
  useLayoutEffect(() => {
    if (data) onCurrencies?.(currencies, suggested);
  }, [data, currencies, suggested, onCurrencies]);
  const otherCurrencies = currencies.filter((c) => c !== currency);

  const country = data?.country ?? null;
  useLayoutEffect(
    () => onState?.({ loaded, online, manual, failed, country, currency, retry }),
    [loaded, online, manual, failed, country, currency, retry, onState],
  );
  // الاسم يتبع اختيار الكافل فوراً، ولو كانت طرق دولته لا تزال تُقرأ
  const named = loaded ? country : (payerCountry ?? country);
  const local = currencyTable?.localCurrencyOf(country) ?? null;
  const fetchQuote = useDataFn("payments.fx", getFxQuote);
  const needsQuote = Boolean(local && local !== currency);
  const { data: quote } = useQuery({
    queryKey: useDataKey(["fx-quote", currency, local]),
    queryFn: () => fetchQuote({ data: { from: currency, to: local as string } }),
    staleTime: 10 * 60_000,
    enabled: needsQuote,
  });
  const shown = displayFor({ amount, chargeCurrency: currency, localCurrency: local, quote });
  const shownQuote = shownQuoteOf(shown, quote);
  const sqId = shownQuote?.rateId ?? null;
  const sqAmount = shownQuote?.amount ?? null;
  const sqCurrency = shownQuote?.currency ?? null;
  useLayoutEffect(
    () =>
      onMethod(
        selProvider && selMethod
          ? {
              provider: selProvider,
              method: selMethod,
              payerCountry,
              shownCountry: country,
              shownQuote:
                sqId && sqAmount != null && sqCurrency
                  ? { rateId: sqId, amount: sqAmount, currency: sqCurrency }
                  : null,
            }
          : null,
      ),
    [selProvider, selMethod, payerCountry, country, sqId, sqAmount, sqCurrency, onMethod],
  );
  const label = (o: CheckoutOption) => (locale === "ar" ? o.label_ar : o.label_en);

  const pick = (o: CheckoutOption) => (
    <label
      key={`${o.provider}:${o.method}`}
      className="border-border has-[:checked]:border-primary flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm"
    >
      <input
        type="radio"
        name="pay-method"
        className="accent-primary"
        checked={selected === o}
        onChange={() => setChosen(`${o.provider}:${o.method}`)}
      />
      <span className="font-bold">{label(o)}</span>
    </label>
  );

  return (
    <div className="space-y-2" data-pay-route aria-busy={rereading}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t.payFrom}:</span>
        {editing ? (
          <select
            aria-label={t.payFrom}
            className="border-border bg-background min-h-11 rounded-lg border px-2"
            value={country ?? ""}
            onChange={(e) => {
              // «بلدٌ آخر» يمسح المحفوظ أيضاً، فلا يعود البلد القديم من التخزين.
              const next = choosePayerCountry({ explicit, stored }, e.target.value || null);
              setExplicit(next.explicit);
              setStored(next.stored);
              storePayerCountry(next.explicit);
              // اختيارٌ صريح: يُحفظ على الحساب أيضاً لمن دخل، بلا انتظار ولا منعٍ للدفع.
              void import("@/lib/payer-country-account").then((m) =>
                m.rememberPayerCountryOnAccount(next.explicit),
              );
              setEditing(false);
            }}
          >
            <option value="">{t.anywhere}</option>
            {(currencyTable?.payerCountriesIn(locale) ?? (country ? [country] : [])).map((c) => (
              <option key={c} value={c}>
                {countryName(c, locale)}
              </option>
            ))}
          </select>
        ) : (
          <>
            <span className="font-bold">{named ? countryName(named, locale) : t.anywhere}</span>
            {country === named && (data?.source === "edge" || data?.source === "account") && (
              <span className="text-muted-foreground text-xs" data-payer-source={data.source}>
                ({data.source === "edge" ? t.fromEdge : t.fromAccount})
              </span>
            )}
            <button
              type="button"
              className="text-primary inline-flex min-h-11 min-w-11 items-center justify-center font-bold underline-offset-4 hover:underline"
              onClick={() => setEditing(true)}
            >
              {t.change}
            </button>
          </>
        )}
      </div>
      {!explained && failed && !data && (
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
          <span role="status">{t.failed}</span>
          <button
            type="button"
            className="text-primary inline-flex min-h-11 items-center font-bold underline-offset-4 hover:underline"
            onClick={retry}
          >
            {t.retry}
          </button>
        </p>
      )}
      {!explained && data && all.length === 0 && (
        <p className="text-muted-foreground text-xs">{t.none}</p>
      )}
      {data && data.featured.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-muted-foreground mb-1 text-xs">{t.best}</legend>
          {data.featured.map(pick)}
        </fieldset>
      )}
      {data && data.others.length > 0 && (
        <details className="text-sm">
          <summary className="text-muted-foreground cursor-pointer text-xs">{t.others}</summary>
          <div className="mt-2 space-y-2">{data.others.map(pick)}</div>
        </details>
      )}
      {data && onCurrency && otherCurrencies.length > 0 && (
        <div className="space-y-1" data-currency-switch>
          <p className="text-muted-foreground text-xs leading-5">{t.alsoIn}</p>
          <div className="flex flex-wrap gap-2">
            {otherCurrencies.map((c) => (
              <button
                key={c}
                type="button"
                className="border-border text-primary inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-bold"
                onClick={() => onCurrency(c)}
              >
                {t.switchTo(c)}
              </button>
            ))}
          </div>
        </div>
      )}
      {charging && selected && amount > 0 && (
        <p className="text-muted-foreground text-xs leading-5" data-fx-line={shown.kind}>
          {shown.kind === "approx"
            ? t.approx(
                formatMoney(shown.snapshot.amount, shown.snapshot.currency, locale),
                formatMoney(amount, currency, locale),
                currency,
                rateDay(shown.snapshot.asOf, locale),
              )
            : shown.kind === "charge_only" && (!needsQuote || quote !== undefined)
              ? t.chargeOnly(formatMoney(amount, currency, locale), currency)
              : t.charge(formatMoney(amount, currency, locale), currency)}
        </p>
      )}
      {/* where the sponsorship goes: ownership only; the trial charges nothing, so it passes false */}
      {payLine && (
        <p className="text-small text-foreground text-pretty" data-owner-pay-line>
          {brandFor(locale).ownerPayLine}
        </p>
      )}
      {/* قبل الدفع لا بعده: من يدفع بغير العربية يجد صفحات حسابه بعدها عربيةً (`_authenticated`) */}
      {locale !== "ar" && !demo && (
        <p className="text-small text-muted-foreground" data-account-arabic>
          {t.accountArabic}
        </p>
      )}
    </div>
  );
}
