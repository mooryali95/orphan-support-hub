/**
 * ملاحظة المراجع تخرج في إشعارٍ للجهة، فلا تحمل اسم الطفل: القاعدة تردّها بالرمز
 * `note_names_child` (هجرة 20261230120000) قبل أن يُسجَّل القرار، والشاشة تقول ما يُصلَح.
 */
export const NOTE_NAMES_CHILD =
  "اكتب الملاحظة بلا اسم الطفل، فهي تُرسل في إشعار. لم يُسجَّل القرار.";

/** نصّ خطأ القرار: جملةٌ مفهومة لهذا الرفض، وما سواه كما تقوله الشاشة. */
export function decisionErrorText(error: string | null | undefined, fallback: string): string {
  return error === "note_names_child" ? NOTE_NAMES_CHILD : fallback;
}
