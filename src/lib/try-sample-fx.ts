import type { FxRate } from "@/lib/currency";
import type { PayOptions } from "@/lib/pay-options";
import { TRY_CURRENCY, tryPayOptions, type TryChild } from "@/lib/try-demo";

/**
 * أسعارٌ نموذجية للتجربة وحدها (استرشادية، مصدرها «sample:trial»): كافلٌ في مصر يرى
 * الجنيه، وفي باكستان وسريلانكا والسنغال عملات بلدانها. لا تبلغ الخادم ولا عطاءً حقيقياً.
 * في ملفٍّ خاص لا في try-demo (الحزمة المشتركة): صفحتا الطفل والدفع وحدهما تحملانه.
 */
export const TRY_SAMPLE_RATES: readonly FxRate[] = (
  [
    ["EGP", 52.5],
    ["PKR", 300],
    ["LKR", 318],
    ["XOF", 655.957],
  ] as const
).map(([quote, rate]) => ({
  base: TRY_CURRENCY,
  quote,
  rate,
  asOf: "2026-11-28",
  source: "sample:trial",
  indicative: true,
}));

/**
 * خيارات الدفع لطفل التجربة مع عملة بلد الكافل إن كان لها سعرٌ نموذجي، وعملةٍ ثبّتها
 * الكافل (اختارها أو كتب بها مبلغاً) فتبقى ممّا يُدفع به إن غيّر بلده.
 */
export function tryPayOptionsFor(
  c: Pick<TryChild, "co">,
  payerCurrency?: string | null,
  keep?: string | null,
): PayOptions {
  const out = tryPayOptions(c);
  for (const [cur, kind] of [
    [payerCurrency, "payer"],
    [keep, "operating"],
  ] as const) {
    const code = (cur ?? "").toUpperCase();
    const sample = TRY_SAMPLE_RATES.find((r) => r.quote === code);
    if (!sample || out.options.some((o) => o.currency === code)) continue;
    out.options = [...out.options, { currency: code, kind }];
    out.rates = [...out.rates, sample];
  }
  return out;
}
