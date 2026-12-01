import { manualProvider } from "./manual";
import { isProviderReady, providerById } from "./registry";
import type { PaymentProvider } from "./types";

export * from "./types";
export { capabilitiesOf, isProviderReady, providerById, registeredProviders } from "./registry";

/**
 * اختيار المزوّد. `PAYMENT_PROVIDER=creem` يفعّل Creem، ولا يُفعَّل إلا
 * إذا اكتملت أسراره فعلاً — فمفتاح ناقص يعني رجوعاً إلى التحويل اليدوي
 * لا صفحة دفع مكسورة أمام الكافل.
 */
export function paymentProvider(): PaymentProvider {
  const chosen = process.env["PAYMENT_PROVIDER"];
  if (chosen === "creem" && isProviderReady("creem"))
    return providerById("creem") ?? manualProvider;
  return manualProvider;
}

/** ما تحتاجه الواجهة لتعرف كيف تصف مسار الدفع للكافل. */
export function paymentMode() {
  const p = paymentProvider();
  return {
    provider: p.id,
    recurring: p.supportsRecurring(),
    online: p.id !== "manual",
  };
}
