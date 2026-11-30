/**
 * صفحة 404: عنوانها وتخطيط أزرارها، في وحدةٍ صغيرة تُختبر دون رسم الجذر.
 */

/** «عنوان الصفحة · اسم المنصّة». */
export const pageTitle = (title: string, brand: string): string => `${title} · ${brand}`;

/**
 * مسارٌ غير معروف لا يطابق إلا الجذر وحده، وكل صفحةٍ حقيقية تطابق الجذر وابناً له على الأقل.
 * فعنوان الرأس عندئذٍ عنوان 404 لا عنوان المنصّة.
 */
export const isRootOnlyMatch = (matches: ReadonlyArray<unknown>): boolean => matches.length === 1;

/**
 * أزرار 404: تحت `sm` عمودٌ بعرضٍ كامل (كل زرّ بارتفاع 44px على الأقل من `h-11`)، فلا تنكسر
 * على 360 إلى صفّين غير متساويين، ومن `sm` فصاعداً صفٌّ واحد في الوسط.
 */
export const NOT_FOUND_ACTIONS =
  "mt-6 flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center";
