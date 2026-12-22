import { manualProvider } from "./manual";
import { isProviderReady, paymentEnv, providerById, registeredProviders } from "./registry";
import type { PaymentProvider } from "./types";

export * from "./types";
export { capabilitiesOf, isProviderReady, providerById, registeredProviders } from "./registry";

/**
 * اختيار المزوّد. `PAYMENT_PROVIDER=creem` يفعّل Creem، ولا يُفعَّل إلا
 * إذا اكتملت أسراره فعلاً — فمفتاح ناقص يعني رجوعاً إلى التحويل اليدوي
 * لا صفحة دفع مكسورة أمام الكافل.
 */
export function paymentProvider(stopped?: ReadonlySet<string>): PaymentProvider {
  const chosen = process.env["PAYMENT_PROVIDER"];
  // الإيقاف الطارئ يُعيد المسار الافتراضي إلى التحويل اليدوي، لا إلى مزوّدٍ موقوف.
  if (chosen === "creem" && isProviderReady("creem", "live", stopped))
    return providerById("creem") ?? manualProvider;
  return manualProvider;
}

/**
 * من يوقف اشتراكاً أو يلغيه: من بدأ عنده، والطريق المنشور هو ما اختاره لا `PAYMENT_PROVIDER`.
 * الإيقاف الطارئ لا يمنعه: يمنع خصماً جديداً، ولا يمنع إيقاف خصم. و`null` حين لا أسرار له هنا.
 */
export function subscriptionProvider(id: string | null): PaymentProvider | null {
  if (!id) return paymentProvider();
  return isProviderReady(id, paymentEnv()) ? providerById(id) : null;
}

/**
 * المزوّدون الموقوفون إيقافاً طارئاً من القاعدة (خادمٌ فقط). إن تعذّرت القراءة فكلّ
 * مزوّدٍ إلكتروني يُعدّ موقوفاً: الإغلاق عند الشكّ لا الفتح.
 */
export async function loadStoppedProviders(db: {
  rpc(fn: string): PromiseLike<{ data: unknown; error: unknown }>;
}): Promise<ReadonlySet<string>> {
  try {
    const res = await db.rpc("payment_stopped_providers");
    if (!res.error && Array.isArray(res.data)) return new Set(res.data.map(String));
  } catch {
    // يسقط إلى الإغلاق أدناه.
  }
  return new Set(
    registeredProviders()
      .map((p) => p.id)
      .filter((id) => id !== "manual"),
  );
}

/** ما تحتاجه الواجهة لتعرف كيف تصف مسار الدفع للكافل. */
export function paymentMode(stopped?: ReadonlySet<string>) {
  const p = paymentProvider(stopped);
  return {
    provider: p.id,
    recurring: p.supportsRecurring(),
    online: p.id !== "manual",
  };
}
