/**
 * كلماتُ صفوف الصندوق بلغةٍ غير العربية تُحمَّل عند الحاجة: قارئ العربية يقرأ نصّ القاعدة نفسه، فلا تثقل بها صفحته.
 * وقبل أن تصل، أو إن تعثّرت، يبقى السطر كما كتبته القاعدة.
 */
type Words = typeof import("./money-line");

let words: Words | null = null;

export const loadMoneyWords = async () => {
  words = await import("./money-line");
  return true;
};
export const moneyWords = () => words;
