import type { GuestReceipt } from "@/lib/guest-checkout.functions";

/** عنوان صفحة الشكر يتبع حال الإيصال، فلا تقول «وصل دعمك» لدفعةٍ رُدّت أو لم تُؤكَّد. */
export type ThanksHeadline =
  | "no_token"
  | "pending"
  | "paid"
  | "partially_refunded"
  | "refunded"
  | "needs_review"
  | "disputed"
  | "cancelled"
  | "claimed";

type ReceiptLike = Pick<GuestReceipt, "status" | "refund_state" | "refunded_amount" | "by_account">;

/** حال الردّ: من الخادم إن أرسله، وإلا من الحالة والمبلغ المردود. */
export function refundStateOf(r: ReceiptLike): "none" | "partial" | "full" {
  if (r.refund_state) return r.refund_state;
  if (r.status === "refunded") return "full";
  return Number(r.refunded_amount ?? 0) > 0 ? "partial" : "none";
}

/**
 * دفعةٌ رُدّ بعضُها: ما رُدّ، وما وُعد بردّه ولم يصل، وما بقي منها دعماً. باقي دفعةٍ منازَعة أو تُراجَع أو أُلغيت لا يُسمّى
 * دعماً، ولا يُسمّى ما وُعد بردّه.
 */
export function refundSplit(
  r: Pick<GuestReceipt, "status" | "amount" | "refunded_amount" | "returning_amount">,
) {
  const stands = r.status === "paid" || r.status === "claimed";
  const back = Number(r.refunded_amount ?? 0);
  const returning = stands ? Number(r.returning_amount ?? 0) : 0;
  return { back, returning, kept: stands ? Math.max(r.amount - back - returning, 0) : 0 };
}

/**
 * `token` غير معروفٍ بعد (`undefined`) يُعامل كالانتظار، لا كغيابه، فلا يومض نصّ
 * «لا رمز» قبل قراءة الرابط.
 */
export function thanksHeadline(
  token: string | null | undefined,
  receipt: ReceiptLike | null,
): ThanksHeadline {
  if (token === null) return "no_token";
  if (!receipt || receipt.status === "pending_payment" || receipt.status === "past_due") {
    return "pending";
  }
  const refund = refundStateOf(receipt);
  if (refund === "full") return "refunded";
  switch (receipt.status) {
    case "needs_review":
      return "needs_review";
    case "disputed":
      return "disputed";
    case "cancelled":
      return "cancelled";
    case "claimed":
      if (refund === "partial") return "partially_refunded";
      // دُفع من حسابٍ فرُبط من نفسه لحظة الدفع: هو لصاحبه دفعةٌ وصلت، لا دعمٌ طُولب به.
      return receipt.by_account ? "paid" : "claimed";
    default:
      return refund === "partial" ? "partially_refunded" : "paid";
  }
}
