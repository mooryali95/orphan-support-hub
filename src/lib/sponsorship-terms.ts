/**
 * ما يُخصم من الكافل وما يُقيَّد لحاجة الطفل. الكفالة تحفظ الاثنين حين تختلف العملتان: 54 دولاراً تُخصم
 * و50 يورو تُقيَّد. ما يقرؤه الكافل وما يُطابَق به تحويله هو المخصوم؛ والمقيَّد لحساب حصّته من الحاجة.
 */
export type StoredTerms = {
  amount: number | string;
  currency: string;
  charge_amount?: number | string | null;
  charge_currency?: string | null;
};

export type PaidTerms = {
  amount: number;
  currency: string;
  /** ما يُقيَّد لحاجة الطفل بعملتها، حين تختلف عن عملة الدفع. */
  credited?: { amount: number; currency: string };
};

export function paidTerms(s: StoredTerms): PaidTerms {
  const stored = { amount: Number(s.amount), currency: s.currency };
  if (!s.charge_currency || s.charge_amount == null) return stored;
  return { amount: Number(s.charge_amount), currency: s.charge_currency, credited: stored };
}
