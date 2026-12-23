import { creemProvider } from "./creem";
import { manualProvider } from "./manual";
import { fakeProvider } from "./providers/fake";
import type { PaymentEnv, PaymentProvider, ProviderCapabilities } from "./types";

/**
 * سجلّ محوّلات الدفع — تسجيلٌ ثابت في الكود، لا تحميلٌ من القاعدة.
 *
 * القاعدة (`payment_providers`) تحمل الكتالوج وحالته وأسماء الأسرار؛ وهذا السجلّ يحمل
 * الكود الذي ينفّذ. مزوّدٌ في القاعدة بلا محوّلٍ هنا لا يُعرض للكافل أبداً (`isConfigured`
 * false)، فإضافة مزوّدٍ جديد = ملفٌّ في `providers/` وسطرٌ هنا، ثم اختبار العقد.
 */
const PROVIDERS: Readonly<Record<string, PaymentProvider>> = {
  creem: creemProvider,
  manual: manualProvider,
  fake: fakeProvider,
};

export function providerById(id: string): PaymentProvider | null {
  return Object.hasOwn(PROVIDERS, id) ? (PROVIDERS[id] ?? null) : null;
}

export function registeredProviders(): PaymentProvider[] {
  return Object.values(PROVIDERS);
}

const FALLBACK_CAPS: ProviderCapabilities = {
  hostedOnly: true,
  recurring: "none",
  testOnly: false,
  secretNames: [],
  portal: false,
  pause: false,
};

export function capabilitiesOf(p: PaymentProvider): ProviderCapabilities {
  return (
    p.capabilities?.() ?? { ...FALLBACK_CAPS, recurring: p.supportsRecurring() ? "native" : "none" }
  );
}

/**
 * هل المحوّل جاهزٌ في هذا الوضع؟ المزوّد التجريبي لا يكون جاهزاً في live أبداً، والموقوف
 * إيقافاً طارئاً (`stopped`، من `payment_stopped_providers` عبر `loadStoppedProviders`)
 * لا يبدأ دفعاً جديداً. الـwebhook وحده يسأل بلا `stopped`: جلسةٌ بدأت قبل الإيقاف تُسجَّل.
 */
export function isProviderReady(
  id: string,
  env: PaymentEnv = "live",
  stopped?: ReadonlySet<string>,
): boolean {
  const p = providerById(id);
  if (!p) return false;
  if (stopped?.has(id)) return false;
  if (env === "live" && capabilitiesOf(p).testOnly) return false;
  return (p.isConfigured as (env?: PaymentEnv) => boolean)(env);
}

/**
 * وضع التحصيل الفعلي لهذا الخادم: `PAYMENTS_ENV=test` خارج الإنتاج للاختبار، وإلا live.
 * التوجيه يفحص جاهزية المحوّل وبيئة الطريق بهذا الوضع، لا بـlive ثابتة.
 */
export function paymentEnv(): PaymentEnv {
  return process.env["PAYMENTS_ENV"] === "test" && process.env["NODE_ENV"] !== "production"
    ? "test"
    : "live";
}

/** جاهزية الأسرار بالاسم: «مضبوط» أو «ناقص»، بلا قيمة أبداً. */
export function secretReadiness(names: readonly string[]): { name: string; set: boolean }[] {
  return names.map((name) => ({ name, set: Boolean(process.env[name]) }));
}
