/**
 * مفتاح تعهّدات التجربة في مخزنها، في ملفٍّ خفيف: رأس التجربة وغلافها يمسحانه ويسألان هل فيه
 * شيء دون أن يحمّلا `try-support` وكتالوج الأماكن خلفه (ميزانية الصفحات). القراءة والتحقّق من
 * الهدف تبقى في `try-support`.
 */
import { TRY_EVENT } from "@/lib/try-demo";
import { tryStore, type TryStore } from "@/lib/try-store";

export const TRY_PLEDGES_KEY = "try-support:v1";

/** whether this browser holds any stored trial pledge at all (unchecked: `loadPledges` checks) */
export function hasStoredPledges(store: Pick<TryStore, "getItem"> | null = tryStore()): boolean {
  try {
    const v = JSON.parse(store?.getItem(TRY_PLEDGES_KEY) ?? "[]");
    return Array.isArray(v) && v.length > 0;
  } catch {
    return false;
  }
}

export function resetPledges(store: TryStore | null = tryStore()) {
  try {
    store?.removeItem(TRY_PLEDGES_KEY);
  } catch {
    /* nothing to clear */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TRY_EVENT));
}
