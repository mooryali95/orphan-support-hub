/**
 * بعد فعلٍ يُسقط زرَّه أو قائمتَه كلّها: يذهب التركيز إلى أوّل ما بقي ممّا سُمّي، لا إلى أوّل الصفحة.
 * ينتظر الرسمة التالية لأنّ القائمة تتجدّد معه، ويُسأل عن العناصر حينها لا قبلها.
 */
export function focusFirst(find: () => (HTMLElement | null | undefined)[]) {
  setTimeout(() =>
    requestAnimationFrame(() => {
      for (const el of find()) {
        el?.focus();
        if (el && document.activeElement === el) return;
      }
    }),
  );
}
