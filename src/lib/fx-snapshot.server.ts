/**
 * لقطة المقابل المحلي لبلد الكافل بأحدث سعرٍ صالح، أو لا شيء. لا تُفشل الدفع أبداً:
 * المبلغ الملزم هو ما يُخصم بعملة التحصيل.
 */
export async function displaySnapshotFor(
  payerCountry: string | null,
  amount: number,
  currency: string,
): Promise<{
  display_currency?: string;
  display_amount?: number;
  display_rate?: number;
  display_as_of?: string;
}> {
  try {
    const { localCurrencyOf } = await import("@/lib/payer-country");
    const local = localCurrencyOf(payerCountry);
    if (!local || local === currency) return {};
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { untypedRpc } = await import("@/lib/rpc-call");
    const res = await untypedRpc(supabaseAdmin as never).rpc("public_fx_quote", {
      _from: currency,
      _to: local,
    });
    if (res.error) return {};
    const { displayFor } = await import("@/lib/fx-display");
    const v = displayFor({
      amount,
      chargeCurrency: currency,
      localCurrency: local,
      quote: res.data as never,
    });
    if (v.kind !== "approx") return {};
    return {
      display_currency: v.snapshot.currency,
      display_amount: v.snapshot.amount,
      display_rate: v.snapshot.rate,
      display_as_of: v.snapshot.asOf,
    };
  } catch {
    return {};
  }
}
