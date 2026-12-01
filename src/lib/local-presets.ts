/**
 * مبالغ مقترحة بعملة بلد الكافل — أرقامٌ مستديرة تُكتب بالعملة نفسها، لا تحويلٌ لمبلغٍ
 * مختار. تُستعمل حين تكون عملة التعهّد عملة بلد الكافل (طريقةٌ منشورة تحصّل بها)، فيرى
 * كافل مصر 250 و500 و1000 جنيه لا 25 و50 و100. ما لا يُعرف هنا يبقى على المبالغ العامة.
 * الأرقام تحت حدّ الضيف (`GUEST_AMOUNT_CAP`) حتى لا يُقترح ما يُرفض.
 */
export const LOCAL_PRESETS: Readonly<Record<string, readonly [number, number, number]>> = {
  USD: [25, 50, 100],
  EUR: [25, 50, 100],
  GBP: [20, 40, 80],
  CAD: [30, 60, 120],
  AUD: [40, 75, 150],
  SAR: [100, 200, 400],
  AED: [100, 200, 400],
  QAR: [100, 200, 400],
  KWD: [10, 15, 30],
  BHD: [10, 20, 40],
  OMR: [10, 20, 40],
  JOD: [20, 35, 70],
  EGP: [250, 500, 1000],
  TRY: [250, 500, 1000],
  MYR: [100, 200, 400],
  GHS: [250, 500, 1000],
};

export function localPresets(currency: string): readonly [number, number, number] | null {
  return LOCAL_PRESETS[currency.toUpperCase()] ?? null;
}

/** المبلغ الذي يبدأ به الكافل بعملة بلده: أوسط الثلاثة. */
export function localDefaultAmount(currency: string): number | null {
  return localPresets(currency)?.[1] ?? null;
}
