import type { PayerCountrySource } from "@/lib/payer-country";
import type { CheckoutOption, RouteRow } from "@/lib/payment-routes";

/**
 * تحقّق الخادم من طريقة الدفع عند بدء أيّ جلسة (الضيف وصاحب الحساب): يقرأ النسخة
 * المنشورة لدولة الكافل من جديد، ويعيد حلّها بعملة التحصيل والمبلغ والتكرار والإيقاف
 * الطارئ وجاهزية المحوّل، ثم يقبل المزوّد والطريقة فقط إن كانا بين الناتج. الواجهة
 * لا تُصدَّق: ما يُرسَل من المتصفّح اقتراحٌ يُفحص هنا.
 */
export type RoutedChoice =
  | {
      ok: true;
      option: CheckoutOption;
      version: number | null;
      country: string | null;
      source: PayerCountrySource;
    }
  | { ok: false; reason: "method_not_offered" | "routes_unavailable" };

export async function routedChoice(input: {
  headers: Pick<Headers, "get">;
  explicit: string | null;
  /** ما حفظه الكافل سابقاً ودولة حسابه: الترتيب نفسه في `getCheckoutOptions`. */
  stored?: string | null;
  account?: string | null;
  /**
   * الدولة التي عرضتها الواجهة في «أدفع من». ترويسة الحافة اقتراحٌ للعرض: يُبنى عليها
   * التوجيه فقط إن كانت هي المعروضة، وإلا أُهملت (DEFAULT). المصدر يُحفظ مع الجلسة.
   */
  shownCountry?: string | null;
  amount: number;
  currency: string;
  recurring: boolean;
  audience: "guest" | "account";
  stopped: ReadonlySet<string>;
  provider: string;
  method: string | null;
}): Promise<RoutedChoice> {
  const { edgeCountry, resolvePayerCountry } = await import("@/lib/payer-country");
  const { verifyRouteChoice } = await import("@/lib/payment-routes");
  const { normalizeCountry } = await import("@/lib/payment-routes");
  const { isProviderReady, paymentEnv } = await import("@/lib/payments/registry");
  const edge = edgeCountry(input.headers);
  const payer = resolvePayerCountry({
    explicit: input.explicit,
    stored: input.stored ?? null,
    account: input.account ?? null,
    edge: edge && edge === normalizeCountry(input.shownCountry) ? edge : null,
  });
  const env = paymentEnv();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as {
    rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
  };
  const res =
    env === "test"
      ? await db.rpc("server_checkout_options", { _country: payer.code, _env: "test" })
      : await db.rpc("public_checkout_options", { _country: payer.code });
  const body = (res.data ?? null) as { version?: number | null; methods?: RouteRow[] } | null;
  if (res.error || !body || !Array.isArray(body.methods)) {
    return { ok: false, reason: "routes_unavailable" };
  }
  const verdict = verifyRouteChoice(
    {
      routes: body.methods,
      country: payer.code,
      amount: input.amount,
      currency: input.currency,
      recurring: input.recurring,
      audience: input.audience,
      env,
      ready: (p) => isProviderReady(p, env, input.stopped),
    },
    { provider: input.provider, method: input.method },
  );
  if (!verdict.ok) return verdict;
  return {
    ok: true,
    option: verdict.option,
    version: body.version ?? null,
    country: payer.code,
    source: payer.source,
  };
}
