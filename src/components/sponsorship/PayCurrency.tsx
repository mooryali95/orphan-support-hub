import { useEffect, useId, useState, type KeyboardEvent } from "react";

import {
  approxMoney,
  currencyName,
  formatMoneyExact,
  formatRate,
  type ChargeQuote,
  type Payable,
  type PayableKind,
} from "@/lib/currency";
import { countryName } from "@/lib/countries";
import { formatDate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import type { PayOptions } from "@/lib/pay-options";
import { cn } from "@/lib/utils";

/* يُحفظ هنا لا في pay-options (في الحزمة المشتركة): ميزانية الصفحات لا تحتمل زيادة. */
export type PayerSource = "explicit" | "stored" | "account" | "edge" | "default";
export type PayerCurrency = {
  currency: string | null;
  country: string | null;
  source: PayerSource;
};

/**
 * دولة الكافل وعملة بلده بالترتيب الكامل نفسه الذي تعرضه «أدفع من» (`resolvePayerCountry`):
 * اختياره الصريح في هذه الجلسة، ثم المحفوظ، ثم دولة حسابه، ثم اقتراح الحافة، ثم DEFAULT.
 * `ask` يسأل الخادم (الحساب والحافة) حين لا اختيار ولا محفوظ؛ فشله يعني DEFAULT.
 */
export async function resolvePayerCurrency(input: {
  explicit?: string | null | undefined;
  stored: string | null;
  ask: () => Promise<{ code: string | null; source: PayerSource }>;
  localCurrencyOf: (country: string | null) => string | null;
  resolve: (i: { explicit?: string | null; stored?: string | null }) => {
    code: string | null;
    source: PayerSource;
  };
}): Promise<PayerCurrency> {
  let payer = input.resolve({ explicit: input.explicit ?? null, stored: input.stored });
  if (!payer.code)
    payer = await input.ask().catch(() => ({ code: null, source: "default" as const }));
  return { country: payer.code, source: payer.source, currency: input.localCurrencyOf(payer.code) };
}

/**
 * عملة بلد الكافل في المتصفّح، تتبع «أدفع من» حين يغيّرها. جدول العملات وتحديد الدولة
 * يُحمَّلان كسولاً فلا يثقلان الصفحة. currency = null حتى يُعرف، أو إن لم تُعرف دولته.
 */
export function usePayerCurrency(): PayerCurrency {
  const [payer, setPayer] = useState<PayerCurrency>(UNKNOWN_PAYER);
  useEffect(() => {
    let live = true;
    let turn = 0;
    const run = async (explicit?: string | null) => {
      const mine = ++turn;
      const [lc, pc] = await Promise.all([
        import("@/lib/local-currency"),
        import("@/lib/payer-country"),
      ]);
      const next = await resolvePayerCurrency({
        explicit,
        stored: pc.readStoredPayerCountry(),
        ask: async () =>
          (await import("@/lib/payment-routing.functions")).getPayerCountry({ data: {} }),
        localCurrencyOf: lc.localCurrencyOf,
        resolve: pc.resolvePayerCountry,
      });
      if (live && mine === turn) setPayer(next);
    };
    run().catch(() => undefined);
    const onChange = (e: Event) =>
      void run((e as CustomEvent<string | null>).detail ?? null).catch(() => undefined);
    window.addEventListener(PAYER_EVENT, onChange);
    return () => {
      live = false;
      window.removeEventListener(PAYER_EVENT, onChange);
    };
  }, []);
  return payer;
}

const UNKNOWN_PAYER: PayerCurrency = { currency: null, country: null, source: "default" };
/** = PAYER_COUNTRY_EVENT في payer-country (لا يُستورد هنا كي يبقى كسولاً). */
const PAYER_EVENT = "kahatayn:payer-country";

/**
 * عملة الورقة: ما اختاره الكافل صراحةً (أو ثبّته بكتابة مبلغ) ما دام ممّا يُدفع به،
 * وإلا الأولى — عملة بلده إن كانت ممّا يُدفع به، وإلا عملة الملفّ. فتغيير «أدفع من»
 * يغيّر العملة فقط حين لم يلمسها الكافل، ولا يتبدّل تعهّدٌ كتبه تحته.
 */
export function sheetPayCurrency(o: PayOptions, chosen: string | null): string {
  if (chosen && o.options.some((p) => p.currency === chosen)) return chosen;
  return o.options[0]?.currency ?? o.needCurrency;
}

/**
 * عملة الكافل أولاً: إن كانت عملة بلده ممّا يُدفع به لهذا الطفل صارت الافتراضية
 * ووُسمت «عملة بلدك»؛ والباقي يبقى بترتيبه خياراً صريحاً. العملة تتبع بلد من يدفع،
 * لا بلد الطفل؛ وبلا عملة كافلٍ معروفة تبقى الخيارات كما هي (عملة الحاجة بلا تحويل).
 */
export function withPayerCurrency(o: PayOptions, payerCurrency: string | null): PayOptions {
  const cur = (payerCurrency ?? "").trim().toUpperCase();
  const at = o.options.findIndex((p) => p.currency === cur);
  if (!cur || at < 0) return o;
  const rest = o.options.filter((_, i) => i !== at);
  return { ...o, options: [{ currency: cur, kind: "payer" }, ...rest] };
}

const COPY = defineCopy("components/sponsorship/PayCurrency", {
  ar: {
    label: "عملة الدفع",
    noFx: "بلا تحويل",
    payer: "عملة بلدك",
    payerEdge: (country: string) => `عملة بلدك بحسب موقعك التقريبي (${country}).`,
    payerAccount: (country: string) => `عملة بلدك بحسب حسابك (${country}).`,
    charged: "يُخصم منك",
    credited: (name: string) => `يُقيَّد لحاجة ${name}`,
    rate: (rate: string, date: string) => `السعر: ${rate}، بتاريخ ${date}.`,
    indicative: "سعرٌ استرشادي لا سعر السوق اللحظي.",
    fixed: "يُحفظ السعر المطبَّق مع عطائك، فلا يتغيّر ما قُيِّد للطفل بعده.",
  },
  en: {
    label: "Payment currency",
    noFx: "No conversion",
    payer: "Your country's currency",
    payerEdge: (country: string) =>
      `Your country's currency, based on your approximate location (${country}).`,
    payerAccount: (country: string) =>
      `Your country's currency, based on your account (${country}).`,
    charged: "You are charged",
    credited: (name: string) => `Credited to ${name}'s need`,
    rate: (rate: string, date: string) => `Rate: ${rate}, dated ${date}.`,
    indicative: "An indicative rate, not a live market rate.",
    fixed:
      "The rate applied is stored with your gift, so the amount credited does not change later.",
  },
});

/**
 * اختيار عملة الدفع. العملة تتبع بلد الكافل لا بلد الطفل (AGENTS «Payment routing»):
 * عملة بلده وحدها تُوسم «عملة بلدك»، وما عداها يُسمّى باسمه ورمزه فقط؛ وعملة حاجة
 * الملفّ تُوسم «بلا تحويل» سياقاً، ولا تُنسب عملةٌ إلى بلد الطفل أبداً. مجموعة اختيارٍ
 * واحد (راديو)؛ ولا تُرسم إن لم يكن ثمّة إلا عملة واحدة.
 */
export function PayCurrencyChoice({
  options,
  value,
  onChange,
  className,
  payer,
}: {
  options: readonly Payable[];
  value: string;
  onChange: (currency: string) => void;
  className?: string;
  /** من أين عُرفت عملة بلده: يُقال إن كانت من الحافة أو الحساب، لا من اختياره. */
  payer?: PayerCurrency;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const labelId = useId();
  const list = options;
  if (list.length < 2) return null;
  const kindLabel = (kind: PayableKind) => payCurrencyHint(kind, c);
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const at = Math.max(
      0,
      list.findIndex((o) => o.currency === value),
    );
    const forward =
      e.key === "ArrowDown" || e.key === (locale === "ar" ? "ArrowLeft" : "ArrowRight");
    const next = list[(at + (forward ? 1 : list.length - 1)) % list.length]!;
    onChange(next.currency);
    e.currentTarget.querySelector<HTMLElement>(`[data-currency="${next.currency}"]`)?.focus();
  }
  return (
    <div className={className}>
      <p id={labelId} className="text-sm font-semibold">
        {c.label}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={onKey}
        className="mt-2 grid gap-1 rounded-xl bg-secondary p-1"
        style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}
      >
        {list.map((o) => {
          const on = o.currency === value;
          return (
            <button
              key={o.currency}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              data-currency={o.currency}
              onClick={() => onChange(o.currency)}
              className={cn(
                "flex min-h-14 min-w-0 flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center transition-colors",
                on
                  ? "bg-card text-foreground shadow-raise dark:bg-foreground/10"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="text-sm font-bold">
                <bdi>{currencyName(o.currency, locale)}</bdi>{" "}
                <span className="font-normal tabular-nums" dir="ltr">
                  {o.currency}
                </span>
              </span>
              {kindLabel(o.kind) ? (
                <span className="text-xs leading-5">{kindLabel(o.kind)}</span>
              ) : null}
            </button>
          );
        })}
      </div>
      {payer?.country &&
      (payer.source === "edge" || payer.source === "account") &&
      list.some((o) => o.kind === "payer") ? (
        <p
          className="mt-1 text-xs leading-5 text-muted-foreground"
          data-payer-source={payer.source}
        >
          {(payer.source === "edge" ? c.payerEdge : c.payerAccount)(
            countryName(payer.country, locale),
          )}
        </p>
      ) : null}
    </div>
  );
}

/** السطر الثاني لزرّ العملة: بلد الكافل، أو «بلا تحويل» لعملة الحاجة، وإلا لا شيء. */
export function payCurrencyHint(
  kind: PayableKind,
  c: { payer: string; noFx: string },
): string | null {
  if (kind === "payer") return c.payer;
  if (kind === "need") return c.noFx;
  return null;
}

/**
 * ما يُخصم وما يُقيَّد حين تختلف عملة الدفع عن عملة الحاجة: المبلغان، والسعر
 * بتاريخه، وأنه استرشادي إن كان كذلك. لا يُرسم حين لا تحويل.
 */
export function FxNote({
  quote,
  childName,
  className,
}: {
  quote: ChargeQuote | null;
  childName: string;
  className?: string;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  if (!quote?.fx) return null;
  const { charged, credited, fx } = quote;
  return (
    <div
      data-fx-note
      aria-live="polite"
      className={cn("rounded-xl border border-border p-3 text-sm leading-7", className)}
    >
      <dl className="space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">{c.charged}</dt>
          <dd className="font-bold tabular-nums">
            {formatMoneyExact(charged.amount, charged.currency, locale)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="min-w-0 text-muted-foreground">{c.credited(childName)}</dt>
          <dd className="shrink-0 font-bold tabular-nums">
            {approxMoney(credited.amount, credited.currency, locale)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs leading-6 text-muted-foreground">
        {c.rate(formatRate(fx, locale), formatDate(fx.asOf, locale))}{" "}
        {fx.indicative ? `${c.indicative} ` : ""}
        {c.fixed}
      </p>
    </div>
  );
}
