/**
 * سجلّ نقل الدعم (ربط دعم الضيف بحسابٍ ببريدٍ مختلف) كما تراه الإدارة: حقولٌ مسمّاة
 * فقط، فلا يعبر بريدٌ صريح ولا معرّف طفل حتى لو أعادت القاعدة أكثر مما يلزم.
 */

export const TRANSFER_PAGE_SIZE = 25;

export type ClaimTransferKind = "one_off" | "child_monthly";

export type ClaimTransferRow = {
  id: string;
  created_at: string;
  receipt_no: string | null;
  amount: number;
  currency: string;
  kind: ClaimTransferKind;
  payer_hint: string;
  account_hint: string;
};

/** تلميحٌ مقنّع فقط؛ ما يبدو بريداً كاملاً يُقنَّع هنا احتياطاً. */
export function safeHint(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  if (!s) return "";
  if (s.includes("•")) return s;
  const at = s.indexOf("@");
  if (at <= 0) return "•••";
  return `${s[0]}•••${s.slice(at)}`;
}

export function toTransferRows(data: unknown): ClaimTransferRow[] {
  if (!Array.isArray(data)) return [];
  return data.map((raw: unknown) => {
    const r = (raw ?? {}) as Partial<Record<keyof ClaimTransferRow, unknown>>;
    return {
      id: String(r.id),
      created_at: String(r.created_at),
      receipt_no: r.receipt_no == null ? null : String(r.receipt_no),
      amount: Number(r.amount ?? 0),
      currency: String(r.currency ?? ""),
      kind: r.kind === "child_monthly" ? "child_monthly" : "one_off",
      payer_hint: safeHint(r.payer_hint),
      account_hint: safeHint(r.account_hint),
    };
  });
}
