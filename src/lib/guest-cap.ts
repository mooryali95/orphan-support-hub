/**
 * حدّ مبلغ الضيف بكلّ عملة (يطابق `guest_amount_cap(text)` في القاعدة، هجرة
 * 20261222120000): ما فوقه يحتاج حساباً. أرقامٌ مستديرة ثابتة بالعملة نفسها تقارب
 * ألف دولار، لا تحويلٌ لمبلغ؛ وعملةٌ غير مذكورة تبقى على 1000 (الأحوط).
 */
export const GUEST_CAP_DEFAULT = 1000;

/** أقلّ مبلغٍ يُدفع إلكترونياً من ورقة الدعم، للضيف ولصاحب الحساب. */
export const GUEST_AMOUNT_MIN = 5;

export const GUEST_CAPS: Readonly<Record<string, number>> = {
  USD: 1000,
  EUR: 1000,
  GBP: 800,
  CAD: 1400,
  AUD: 1500,
  SAR: 4000,
  AED: 4000,
  QAR: 4000,
  KWD: 300,
  BHD: 400,
  OMR: 400,
  JOD: 700,
  EGP: 50000,
  TRY: 35000,
  MYR: 4500,
  GHS: 15000,
  PKR: 280000,
  LKR: 300000,
  THB: 35000,
  XOF: 600000,
  SDG: 600000,
};

export function guestAmountCap(currency: string): number {
  return GUEST_CAPS[currency.toUpperCase()] ?? GUEST_CAP_DEFAULT;
}
