import type { DisplaySnapshot, FxQuote, ShownQuote } from "@/lib/fx-display";

export type DisplayColumns = {
  display_currency?: string;
  display_amount?: number;
  display_rate?: number;
  display_as_of?: string;
};

export type DisplaySnapshotResult =
  | { ok: true; columns: DisplayColumns }
  | { ok: false; error: string; fresh: DisplaySnapshot | null };

/** رسالة الرفض حين تغيّر السعر بعد العرض: يُعرض الرقم الجديد قبل أيّ خصم. */
export function fxChangedMessage(fresh: DisplaySnapshot | null): string {
  return fresh
    ? `تغيّر سعر الصرف منذ عرضنا لك المقابل. صار ما يعادل ≈ ${fresh.amount} ${fresh.currency} (سعر ${fresh.asOf}). راجع المبلغ ثم اضغط الدفع من جديد؛ لم يُخصم شيء.`
    : "لم يعد سعر الصرف الذي عرضناه لك صالحاً، فلا نعرض مقابلاً بعملة بلدك الآن. راجع المبلغ بعملة الخصم ثم اضغط الدفع من جديد؛ لم يُخصم شيء.";
}

/**
 * لقطة المقابل المحلي كما رآها الكافل قبل الدفع، وحدها. ترسل الواجهة صفّ السعر الذي
 * عرضت به المقابل (`shown`)، فيتحقّق الخادم أنه الحالي أو ما زال ضمن العمر الأقصى، وأن
 * المقابل المحسوب منه هو المعروض، ثم يحفظه. وإلا يرفض بالرقم الجديد، فيراه الكافل
 * قبل الخصم. بلا معروض (لم يُعرض مقابل) لا يُحفظ شيء، ولا يُنسب إلى الكافل ما لم يره.
 */
export async function displaySnapshotFor(
  payerCountry: string | null,
  amount: number,
  currency: string,
  shown: ShownQuote | null | undefined,
): Promise<DisplaySnapshotResult> {
  if (!shown) return { ok: true, columns: {} };
  const { localCurrencyOf } = await import("@/lib/local-currency");
  const local = localCurrencyOf(payerCountry);
  const { verifyShownQuote } = await import("@/lib/fx-display");
  let shownRow: FxQuote | null = null;
  let current: FxQuote | null = null;
  if (local && local !== currency) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { untypedRpc } = await import("@/lib/rpc-call");
      const db = untypedRpc(supabaseAdmin as never);
      const [row, now] = await Promise.all([
        db.rpc("fx_quote_check", { _id: shown.rateId, _from: currency, _to: local }),
        db.rpc("public_fx_quote", { _from: currency, _to: local }),
      ]);
      const num = (q: FxQuote | null): FxQuote | null =>
        q ? { ...q, rate: q.rate == null ? null : Number(q.rate) } : null;
      shownRow = row.error ? null : num(row.data as FxQuote | null);
      current = now.error ? null : num(now.data as FxQuote | null);
    } catch {
      shownRow = null;
    }
  }
  const v = verifyShownQuote({
    shown,
    amount,
    chargeCurrency: currency,
    localCurrency: local,
    shownRow,
    current,
  });
  if (!v.ok) return { ok: false, error: fxChangedMessage(v.fresh), fresh: v.fresh };
  if (!v.snapshot) return { ok: true, columns: {} };
  return {
    ok: true,
    columns: {
      display_currency: v.snapshot.currency,
      display_amount: v.snapshot.amount,
      display_rate: v.snapshot.rate,
      display_as_of: v.snapshot.asOf,
    },
  };
}
