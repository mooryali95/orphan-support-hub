import { useState, useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * هل تمّ التركيب في المتصفّح؟ على الخادم وأثناء الإماء: لا، ثم نعم في الرسم التالي. ما يختلف بين
 * الخادم والمتصفّح (الوقت، والتخزين، وmatchMedia) يُقرأ بعده، فلا يقع خطأ الإماء 418 أو 419.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

/** «الآن» ثابتاً للمكوّن بعد التركيب، وnull قبله، فلا يرسم الخادم وقتاً يخالفه المتصفّح. */
export function useNow(): number | null {
  const hydrated = useHydrated();
  const [now] = useState(() => Date.now());
  return hydrated ? now : null;
}
