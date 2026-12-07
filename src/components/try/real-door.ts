/*
 * وجهة باب الرحلة الحقيقية من التجربة (ملفّ تجربة، يُحذف معها).
 * لا يَعِد الباب بأطفالٍ حقيقيين إلا إن نُشر ملفٌّ فعلاً: دليلٌ فارغ مؤكَّد يذهب إلى «ادعم»
 * بنصٍّ صادق، والقراءة المجهولة (تحميل أو خطأ) تبقى على الدليل بنصٍّ لا يَعِد بشيء.
 */
export type RealDoor = "children" | "launching" | "unknown";

export function realDoorOf(
  result: { total?: number | null; error?: string | null } | undefined,
): RealDoor {
  if (!result || result.error || typeof result.total !== "number") return "unknown";
  return result.total > 0 ? "children" : "launching";
}

export const REAL_DOOR_TO = {
  children: "/orphans",
  unknown: "/orphans",
  launching: "/support",
} as const;
