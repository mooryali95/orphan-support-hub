// من أين تأتي اللقطات المرجعية: من عدّاء CI وحده. الخطوط تُرسم بفروقٍ بين الأجهزة،
// فمرجعٌ يُكتب على جهازٍ محلّي يبدو انحرافاً في CI (هكذا ظهرت role-try-admin.* غير
// متتبَّعة). محلّياً تُقارَن اللقطات ولا تُكتب المراجع إلا بـ VISUAL_LOCAL_BASELINES=1.

/** هل يجوز كتابة المراجع في هذه البيئة؟ */
export const mayWriteBaselines = (env = process.env) =>
  Boolean(env.CI) || env.VISUAL_LOCAL_BASELINES === "1";

/**
 * ما يُفعل بلقطة: "write" يكتب المرجع، "compare" يقارن، "missing" مرجعٌ غائب
 * لا يُكتب محلّياً (يُؤخذ من ملف visual-baselines في CI).
 */
export function baselineAction({ update, exists }, env = process.env) {
  if (update || !exists) return mayWriteBaselines(env) ? "write" : "missing";
  return "compare";
}
