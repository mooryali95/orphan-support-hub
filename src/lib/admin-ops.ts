/**
 * أدوات صافية للوحة الإدارة (بلا React، تُختبر وحدها في admin-ops.test.ts):
 * قائمة الدول المنسوخ إليها، وفصل أسعار الصرف المزروعة عن الحقيقية.
 */

/** «LK, pk ،TH» ← ["LK","PK","TH"]: رموزٌ من حرفين، بلا تكرار، ولا النطاق المصدر ولا DEFAULT. */
export function parseCountryList(text: string, from: string): { codes: string[]; bad: string[] } {
  const parts = text
    .split(/[\s,،؛;]+/)
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
  const codes: string[] = [];
  const bad: string[] = [];
  for (const p of parts) {
    if (!/^[A-Z]{2}$/.test(p) || p === from) bad.push(p);
    else if (!codes.includes(p)) codes.push(p);
  }
  return { codes, bad };
}

/** مصدرٌ يبدأ بـ seed: صفٌّ زرعته الهجرات مثالاً، لا سعرٌ أدخله مشرف. */
export const isSeedSource = (source: string | null | undefined): boolean =>
  /^seed:/i.test(source ?? "");

/** الأسعار الحقيقية أولاً، والمزروعة وحدها: الحالة الفارغة تُحسب على الحقيقية. */
export function splitFxRates<R extends { source: string; seed?: boolean }>(
  rates: readonly R[],
): { real: R[]; seed: R[] } {
  const seed = rates.filter((r) => r.seed ?? isSeedSource(r.source));
  return { real: rates.filter((r) => !seed.includes(r)), seed };
}
