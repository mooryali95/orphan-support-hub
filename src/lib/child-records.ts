import type { ChildFileField } from "@/lib/golden-record";

/**
 * مساحة «الأطفال» في الإدارة: لماذا يُقفل تعديلٌ ومن يعتمده. صافٍ بلا React (child-records.test.ts).
 * لا يفتح طريقاً جديداً للكتابة: الإضافة من سجلّ WAMY وطابور الربط أو الإدخال، والتعديل عبر
 * `golden_evaluate` بمراجعة شخصٍ ثانٍ للحقول الحرجة.
 */

export const CHILD_LEVELS = ["two_sources", "primary_source", "under_review"] as const;
export type ChildLevel = (typeof CHILD_LEVELS)[number];

export const LEVEL_LABELS: Record<ChildLevel, string> = {
  two_sources: "موثّق من مصدرين",
  primary_source: "موثّق من المصدر الأساسي",
  under_review: "قيد التحقق",
};

export const VIEWER_KIND_LABELS: Record<string, string> = {
  admin: "الإدارة",
  country_staff: "فريق الدولة",
  sponsor: "كافل",
  org: "جهة ميدانية",
  other: "غير ذلك",
};

/** الحالات التي يُقفل فيها مبلغ الاحتياج على غير المشرف (`need_amount_locked`، drizzle 0010). */
export const NEED_LOCKED_STATUSES = ["under_review", "approved", "fully_sponsored"] as const;

export type Lock = { reason: string; approver: string };

export function needsLock(status: string): Lock | null {
  return (NEED_LOCKED_STATUSES as readonly string[]).includes(status)
    ? {
        reason: "مبالغ الاحتياجات مقفلة منذ دخول الملف المراجعة (need_amount_locked).",
        approver: "مشرف المنصّة وحده يعدّلها من مراجعة الملف.",
      }
    : null;
}

/** أسباب قفل الحقل، بالترتيب الذي يُحسم به؛ قائمةٌ فارغة = يُعدَّل من مصدره بلا حجز. */
export function fieldLocks(f: ChildFileField, activeSponsorships: number): Lock[] {
  const out: Lock[] = [];
  if (f.open_conflict)
    out.push({
      reason: "بين المصدرين خلافٌ مفتوح على هذا الحقل.",
      approver: "يحسمه من صندوق التعارضات مشرفُ الدولة أو مشرفُ المنصّة.",
    });
  if (f.owner === "wamy")
    out.push({
      reason: "الحقل ملك سجلّ WAMY؛ لا يكتبه المكتب ولا المنصّة.",
      approver: "يُصحَّح في سجلّ WAMY ثم يُرفع، فيمرّ بالتقييم.",
    });
  if (f.risk === "critical")
    out.push({
      reason: "حقلٌ حرج: لا يُعتمد تغييره بيد من رفعه.",
      approver: "شخصٌ ثانٍ غير الرافع: مشرف الدولة أو مشرف منصّةٍ آخر، بجلسة aal2.",
    });
  if (f.field_group === "identity" && activeSponsorships > 0)
    out.push({
      reason: "للطفل كفالةٌ قائمة، فهويّته مقفلة بقفل الكفالة.",
      approver: "يُعرض التغيير على مشرف المنصّة مع إشعار الكافل.",
    });
  if (f.pinned)
    out.push({
      reason: "القيمة مثبّتةٌ بقرارٍ سابق حتى ملاحظةٍ أحدث من المصدر.",
      approver: "تُرفع ملاحظةٌ أحدث من المصدر المالك.",
    });
  return out;
}
