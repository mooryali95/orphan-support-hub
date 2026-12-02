import { normalizeCountry } from "@/lib/payment-routes";

/**
 * دولة الكافل — من يدفع، لا دولة الطفل. الترتيب: اختياره الصريح، ثم ما حفظه سابقاً،
 * ثم دولة حسابه، ثم ترويسة الحافة، ثم DEFAULT.
 *
 * ترويسة الحافة اقتراحٌ للعرض: تقترح الدولة في «أدفع من» فيراها الكافل ويغيّرها إن
 * شاء. يُبنى عليها التوجيه في الخادم فقط إن كانت هي الدولة التي عرضتها الواجهة له
 * (`shownCountry` في `routedChoice`)، وإلا أُهملت. والجلسة والدفعة تحفظان الدولة
 * ومصدرها (`payer_country`، `payer_country_source`: explicit/stored/account/edge/
 * default) للتدقيق؛ لا يُحفظ عنوان IP أبداً.
 */
export type PayerCountrySource = "explicit" | "stored" | "account" | "edge" | "default";

export type PayerCountry = { code: string | null; source: PayerCountrySource };

export function resolvePayerCountry(input: {
  explicit?: string | null | undefined;
  stored?: string | null | undefined;
  account?: string | null | undefined;
  edge?: string | null | undefined;
}): PayerCountry {
  const order: [PayerCountrySource, string | null | undefined][] = [
    ["explicit", input.explicit],
    ["stored", input.stored],
    ["account", input.account],
    ["edge", input.edge],
  ];
  for (const [source, value] of order) {
    const code = normalizeCountry(value);
    if (code) return { code, source };
  }
  return { code: null, source: "default" };
}

/** ترويسات الحافة المعروفة (Cloudflare ثم Vercel)؛ أوّل قيمةٍ صالحة. */
export const EDGE_COUNTRY_HEADERS = ["cf-ipcountry", "x-vercel-ip-country"] as const;

export function edgeCountry(headers: Pick<Headers, "get">): string | null {
  for (const h of EDGE_COUNTRY_HEADERS) {
    const code = normalizeCountry(headers.get(h));
    if (code) return code;
  }
  return null;
}

/**
 * اختيار «أدفع من»: دولةٌ صريحة تُقدَّم على المحفوظ، و«بلدٌ آخر» (null) يمسح الاثنين معاً،
 * فلا يعود البلد المحفوظ القديم بعد أن أعرض عنه الكافل.
 */
export function choosePayerCountry(
  prev: { explicit: string | null; stored: string | null },
  value: string | null,
): { explicit: string | null; stored: string | null } {
  const code = normalizeCountry(value);
  return code ? { explicit: code, stored: prev.stored } : { explicit: null, stored: null };
}

/** تفضيلٌ لكل متصفّح فقط (راحة)، يُقرأ ويُكتب داخل try. */
export const PAYER_COUNTRY_KEY = "kahatayn.payer-country";

export function readStoredPayerCountry(): string | null {
  try {
    return normalizeCountry(window.localStorage.getItem(PAYER_COUNTRY_KEY));
  } catch {
    return null;
  }
}

/** يُطلق في النافذة حين يغيّر الكافل «أدفع من»، فتتبعه عملة الورقة (`usePayerCurrency`). */
export const PAYER_COUNTRY_EVENT = "kahatayn:payer-country";

export function storePayerCountry(code: string | null) {
  try {
    if (code) window.localStorage.setItem(PAYER_COUNTRY_KEY, code);
    else window.localStorage.removeItem(PAYER_COUNTRY_KEY);
  } catch {
    // تخزينٌ محجوب: يبقى الاختيار لهذه الجلسة وحدها.
  }
  try {
    window.dispatchEvent(new CustomEvent(PAYER_COUNTRY_EVENT, { detail: code }));
  } catch {
    // لا نافذة (اختبار): لا ورقة تتبع.
  }
}
