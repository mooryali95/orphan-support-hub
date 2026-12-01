/**
 * عملة العرض تتبع بلد الكافل (قرار المالك، docs/design/payment-routing.ar.md).
 *
 * يرى الكافل المبلغ بعملة بلده أولاً. إن حصّلت الطريقة بعملةٍ أخرى عُرض المقابل المحلي
 * تقريبياً بعلامة «≈»، ومعه عملة الخصم وتاريخ السعر وتنبيه رسوم البنك. المبلغ الملزم
 * هو ما يُخصم بعملة التحصيل. سعرٌ غائب أو أقدم من العمر الأقصى لا يُعرض به مقابل.
 * عملة الطفل للتسوية وحدها، ولا تظهر هنا. والكفالة الشهرية تبقى بعملة بدايتها.
 */

/** أحدث سعرٍ كما تعيده `public_fx_quote`: وحدةٌ من `from` = `rate` من `to`. */
export type FxQuote = {
  from: string;
  to: string;
  rate: number | null;
  as_of: string | null;
  fresh: boolean;
  max_age_days: number;
};

/** المقابل المحلي كما يُعرض قبل الدفع ويُحفظ مع الدفعة للإيصال وصفحة الشكر. */
export type DisplaySnapshot = {
  currency: string;
  amount: number;
  rate: number;
  asOf: string;
};

export type DisplayVerdict =
  { kind: "same" } | { kind: "approx"; snapshot: DisplaySnapshot } | { kind: "charge_only" };

const DAY = 86_400_000;

/** هل السعر صالحٌ للعرض الآن؟ الخادم يحكم بـ`fresh`، وهنا تحقّقٌ ثانٍ بالتاريخ. */
export function isFresh(quote: FxQuote | null | undefined, now: Date = new Date()): boolean {
  if (!quote || !quote.fresh || !quote.rate || !(quote.rate > 0) || !quote.as_of) return false;
  const asOf = Date.parse(`${quote.as_of}T00:00:00Z`);
  if (Number.isNaN(asOf)) return false;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return today - asOf <= Math.max(1, quote.max_age_days) * DAY;
}

/**
 * ما يُعرض للكافل: عملة بلده إن كانت عملة التحصيل، أو مقابلٌ تقريبي بسعرٍ صالح، أو
 * الخصم بعملة التحصيل وحده مع ملاحظة.
 */
export function displayFor(input: {
  amount: number;
  chargeCurrency: string;
  localCurrency: string | null;
  quote: FxQuote | null | undefined;
  now?: Date;
}): DisplayVerdict {
  const charge = input.chargeCurrency.toUpperCase();
  const local = input.localCurrency?.toUpperCase() ?? null;
  if (!local || local === charge) return { kind: "same" };
  const q = input.quote;
  if (!q || q.from.toUpperCase() !== charge || q.to.toUpperCase() !== local) {
    return { kind: "charge_only" };
  }
  if (!isFresh(q, input.now) || !(input.amount > 0)) return { kind: "charge_only" };
  const amount = Math.round(input.amount * (q.rate as number) * 100) / 100;
  return {
    kind: "approx",
    snapshot: { currency: local, amount, rate: q.rate as number, asOf: q.as_of as string },
  };
}

/** «2026/12/01»: تاريخ السعر بأرقامٍ ثابتة في الصفحة (UI-18)، معزولاً وسط السطر العربي. */
export function rateDay(asOf: string, _locale?: string): string {
  const [y, m, d] = asOf.split("-");
  return `\u2068${y}/${m}/${d}\u2069`;
}

/**
 * سطر الإيصال وصفحة الشكر: ما خُصم بعملة التحصيل (الملزم)، ومقابله التقريبي بعملة بلد
 * الكافل، والسعر وتاريخه كما عُرضت قبل الدفع.
 */
export function receiptFxLine(
  snap: DisplaySnapshot,
  charged: { amount: number; currency: string },
  locale: string,
  money: (amount: number, currency: string, locale: string) => string,
): string {
  const rate = new Intl.NumberFormat("en", {
    maximumFractionDigits: 4,
  }).format(snap.rate);
  const day = rateDay(snap.asOf, locale);
  const charge = money(charged.amount, charged.currency, locale);
  const local = money(snap.amount, snap.currency, locale);
  return locale === "ar"
    ? `خُصم ${charge}، ويقابله ${local} ≈ بعملة بلدك، بسعر 1 ${charged.currency} = ${rate} ${snap.currency} يوم ${day}.`
    : `Charged ${charge}, about ${local} in your currency, at 1 ${charged.currency} = ${rate} ${snap.currency} on ${day}.`;
}
