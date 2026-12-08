import { defineCopy } from "@/lib/locale";

/** Copy that light modules need, apart from WORK_COPY (page budget). */
export const WORK_ERRORS_COPY = defineCopy("components/admin/data/work-errors", {
  ar: {
    errors: {
      critical_not_bulk: "البند حرج: يُحسم وحده بعينين.",
      not_disagreement: "ليس فرقاً بين المصدرين.",
      too_many: "الدفعة أكبر من الحدّ.",
      nothing_selected: "لم يُحدَّد بند.",
      choice_unknown: "خيارٌ غير مسموح في الحسم الجماعي.",
    } as Record<string, string>,
  },
  en: {
    errors: {
      critical_not_bulk: "Critical item: settled on its own, by two people.",
      not_disagreement: "Not a difference between the sources.",
      too_many: "The batch is over the limit.",
      nothing_selected: "No item selected.",
      choice_unknown: "That choice isn't allowed in bulk.",
    } as Record<string, string>,
  },
});
