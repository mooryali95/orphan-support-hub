/**
 * اختيار طريقة التحصيل في `startCheckout`، منفصلاً ليُختبر كل فرعٍ منه.
 *
 *   • اختيارٌ صريح من الطرق المعروضة: يُقبل كما هو أو يُرفض، بلا بديل.
 *   • بلا اختيار: الطريقة الإلكترونية الافتراضية إن نُشرت لدولة الكافل.
 *   • وإلا اليدوي فقط إن نُشر لدولته وقالته الواجهة (`allowManual`).
 *   • لا تحويل صامت من طريقةٍ إلى أخرى أبداً.
 */
export type RouteCheck =
  | { ok: true; option: { provider: string; method: string }; version: number | null }
  | { ok: false };

export type PickedRoute =
  { ok: true; provider: string; method: string; version: number | null } | { ok: false };

export async function pickCheckoutRoute(input: {
  provider: string | null | undefined;
  method: string | null | undefined;
  allowManual: boolean | undefined;
  /** المزوّد الإلكتروني الافتراضي، أو «manual» إن لم يبقَ غيره. */
  defaultProvider: string;
  /** هل المزوّد مسجَّلٌ في الكود؟ */
  known: (provider: string) => boolean;
  check: (provider: string, method: string | null) => Promise<RouteCheck>;
}): Promise<PickedRoute> {
  const accept = (c: RouteCheck): PickedRoute =>
    c.ok && input.known(c.option.provider)
      ? { ok: true, provider: c.option.provider, method: c.option.method, version: c.version }
      : { ok: false };

  if (input.provider) return accept(await input.check(input.provider, input.method ?? null));

  if (input.defaultProvider !== "manual") {
    const online = await input.check(input.defaultProvider, null);
    if (online.ok) return accept(online);
  }
  if (!input.allowManual) return { ok: false };
  return accept(await input.check("manual", null));
}

/** ما تعرفه الصفحة من لوحة الطرق: هل حُمّلت، وما الاختيار، وهل فيها إلكتروني أو يدوي. */
export type PanelState = {
  loaded: boolean;
  choice: {
    provider: string;
    method: string;
    payerCountry: string | null;
    shownCountry?: string | null;
    shownQuote?: import("@/lib/fx-display").ShownQuote | null;
  } | null;
  online: boolean;
  manual: boolean;
};

/**
 * طلب الدفع من حالة اللوحة: لا شيء قبل أن تُحمَّل (الزرّ ينتظر)، و`allowManual`
 * حين يكون المعروض يدوياً أو لا طريقة إلكترونية منشورة.
 */
export function checkoutRequest(panel: PanelState): {
  payerCountry: string | null;
  shownCountry: string | null;
  shownQuote: import("@/lib/fx-display").ShownQuote | null;
  provider: string | null;
  method: string | null;
  allowManual: boolean;
} | null {
  if (!panel.loaded) return null;
  const c = panel.choice;
  return {
    payerCountry: c?.payerCountry ?? null,
    shownCountry: c?.shownCountry ?? null,
    shownQuote: c?.shownQuote ?? null,
    provider: c?.provider ?? null,
    method: c?.method ?? null,
    allowManual: c?.provider === "manual" || (!panel.online && panel.manual),
  };
}
