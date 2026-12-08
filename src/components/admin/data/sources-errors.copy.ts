import { defineCopy } from "@/lib/locale";

/** Copy that light modules need, apart from SOURCES_LINK_COPY (page budget). */
export const SOURCES_ERRORS_COPY = defineCopy("components/admin/data/sources-errors", {
  ar: {
    errors: {
      failed: "تعذّر التنفيذ. لم يتغيّر شيء.",
      admin_only: "هذا الإجراء لفريق الإدارة وحده.",
      country_unknown: "الدولة ليست في السجلّ.",
      source_unknown: "المنصّة ليست من منصّات هذه الدولة.",
      mode_unknown: "وضعٌ غير معروف.",
      office_source_inactive: "منصّة المكتب ليست في وضع الظلّ أو الفعّال لهذه الدولة.",
      rows_invalid: "الملف فارغ أو أكبر من الحدّ.",
      conflict_closed: "أُغلق هذا البند من قبل.",
      value_invalid: "القيمة غير صالحة لهذا الحقل.",
      orphan_locked: "الطفل مكفول وهويته مقفلة: التعديل بطلب فكٍّ بموافقتين.",
      link_closed: "عولج هذا السجلّ من قبل.",
      orphan_unknown: "الملف ليس من هذه الدولة.",
      already_linked: "هذا الملف مربوطٌ بسجلٍّ آخر من المصدر نفسه.",
      create_primary_only: "إنشاء الملفات من سجلّات الندوة وحدها؛ سجلّ المكتب يُربط.",
      name_required: "السجلّ بلا اسم.",
      gender_required: "السجلّ بلا جنسٍ صالح.",
      note_required: "التأكيد يحتاج سبباً مكتوباً.",
      alert_closed: "حُسم هذا التنبيه من قبل.",
      country_forbidden: "لا صلاحية لك على هذه الدولة لهذا الإجراء.",
      four_eyes_required: "رفعتَ هذا التغيير بنفسك: يحسمه مشرفٌ آخر أو مديرٌ آخر.",
      mfa_required:
        "هذا القرار يحتاج المصادقة الثنائية. فعّلها أو اكتب رمزها من «حسابي ← المصادقة الثنائية»، ثم أعد المحاولة.",
      orphan_frozen: "جمّدت الإدارة هذا الملف: لا يتغيّر ولا يُكفل حتى يُرفع التجميد.",
      user_not_found: "لا حساب مسجّل بهذا البريد.",
      invite_failed: "تعذّر إرسال الدعوة. تحقّق من البريد وأعد المحاولة.",
      role_forbidden: "لا تملك منح هذا الدور أو تعديل هذا العضو.",
      role_unknown: "دورٌ غير معروف.",
    } as Record<string, string>,
  },
  en: {
    errors: {
      failed: "Couldn't complete. Nothing changed.",
      admin_only: "This action is for the admin team only.",
      country_unknown: "The country isn't in the registry.",
      source_unknown: "That platform doesn't belong to this country.",
      mode_unknown: "Unknown mode.",
      office_source_inactive:
        "The office platform isn't in shadow or active mode for this country.",
      rows_invalid: "The file is empty or over the limit.",
      conflict_closed: "This item was already closed.",
      value_invalid: "The value isn't valid for this field.",
      orphan_locked:
        "The child is sponsored and their identity is locked: use a two-approval unlock request.",
      link_closed: "This record was already handled.",
      orphan_unknown: "That file isn't in this country.",
      already_linked: "That file is already linked to another record from the same source.",
      create_primary_only: "Files are created from WAMY records only; office records are linked.",
      name_required: "The record has no name.",
      gender_required: "The record has no valid gender.",
      note_required: "Confirming needs a written reason.",
      alert_closed: "This alert was already settled.",
      country_forbidden: "You don't have this permission for this country.",
      four_eyes_required:
        "You uploaded this change yourself: another supervisor or another admin settles it.",
      mfa_required:
        "This decision needs two-step verification. Turn it on or enter its code in My account → Two-step verification, then try again.",
      orphan_frozen:
        "The admin team froze this file: it can't change or take new sponsorships until it's unfrozen.",
      user_not_found: "No registered account with this email.",
      invite_failed: "The invitation couldn't be sent. Check the email and try again.",
      role_forbidden: "You can't grant this role or change this member.",
      role_unknown: "Unknown role.",
    } as Record<string, string>,
  },
});
