import { defineCopy } from "@/lib/locale";

/** Copy that light modules need, apart from COPY (page budget). */
export const DATA_SHARED_COPY = defineCopy("components/admin/data/shared", {
  ar: {
    loading: "جارٍ التحميل",
    retry: "أعد المحاولة",
    loadFailed: "تعذّر تحميل هذه القائمة. لم يتغيّر شيء.",
    chooseCountry: "اختر الدولة",
    needsUpdateTitle: "تحتاج تحديث قاعدة البيانات",
    needsUpdateText:
      "هذه الخانة تعمل بعد تطبيق حزمة «بناء البيانات» على القاعدة (الملفّ 20261121130000). لم يُحفظ شيء، ولا خلل في الصفحة.",
    errors: {
      failed: "تعذّر التنفيذ. لم يتغيّر شيء.",
      admin_only: "هذا الإجراء لفريق الإدارة وحده.",
      not_saved: "لم يُحفظ: الحساب لا يملك صلاحية الكتابة على جدول الدول.",
      name_required: "اكتب الاسم.",
      country_exists: "هذه الدولة موجودة في السجلّ.",
      country_unknown: "الدولة ليست في سجلّ المنصّة. أضفها من «الدول» أوّلاً.",
      region_exists: "منطقةٌ بهذا الاسم موجودة في هذه الدولة.",
      region_unknown: "المنطقة ليست من مناطق هذه الدولة.",
      region_name_required: "اكتب اسم المنطقة.",
      group_name_required: "اكتب اسم المجموعة (حرفان على الأقل).",
      group_unknown: "المجموعة غير موجودة.",
      group_synced: "هذه المجموعة تأتي من منصّة التشغيل وتُعدَّل هناك.",
      group_has_members: "لا تُنقل المجموعة إلى دولةٍ أخرى وفيها أعضاء. أخرِج أعضاءها أوّلاً.",
      preview_stale: "تغيّر جدول الدول منذ المعاينة. هذه معاينةٌ جديدة؛ راجعها ثم طبّق.",
      rows_invalid: "الدفعة فارغة أو أكبر من الحدّ.",
    },
  },
  en: {
    loading: "Loading",
    retry: "Try again",
    loadFailed: "This list could not be loaded. Nothing changed.",
    chooseCountry: "Choose a country",
    needsUpdateTitle: "A database update is needed",
    needsUpdateText:
      "This section works once the “data building” package is applied to the database (file 20261121130000). Nothing was saved, and the page is not broken.",
    errors: {
      failed: "That did not go through. Nothing changed.",
      admin_only: "This action is for the administration team only.",
      not_saved: "Not saved: this account cannot write to the countries table.",
      name_required: "Enter the name.",
      country_exists: "This country is already in the registry.",
      country_unknown: "The country is not in the platform registry. Add it under Countries first.",
      region_exists: "A region with this name already exists in this country.",
      region_unknown: "The region is not one of this country's regions.",
      region_name_required: "Enter the region name.",
      group_name_required: "Enter the group name (at least two characters).",
      group_unknown: "The group does not exist.",
      group_synced: "This group comes from the operating platform and is edited there.",
      group_has_members:
        "A group with members cannot move to another country. Remove its members first.",
      preview_stale:
        "The countries table changed since the preview. This is a fresh preview; review it, then apply.",
      rows_invalid: "The batch is empty or over the limit.",
    },
  },
});
