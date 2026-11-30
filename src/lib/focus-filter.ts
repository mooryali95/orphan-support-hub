import { resolveCountry } from "@/lib/countries";

/**
 * الوضع الحقيقي يعرض الدول الأساسية وحدها (`public_focus_countries`).
 * القيمة اسماً كانت أو رمزاً تُحلّ إلى رمز البلد ثم تُقابل بالقائمة. وقائمةٌ فارغة تعني أن
 * الهجرة لم تُطبَّق بعد، فلا يُحجب شيء.
 */
export function inFocus(value: string | null | undefined, focus: readonly string[]): boolean {
  if (focus.length === 0) return true;
  const code = resolveCountry(value ?? "");
  return code != null && focus.includes(code);
}

export function onlyFocus<T>(
  items: readonly T[],
  focus: readonly string[],
  key: (item: T) => string | null | undefined,
): T[] {
  return items.filter((i) => inFocus(key(i), focus));
}
