import { defineCopy } from "@/lib/locale";
import { DUTY_CODES, type DutyCode } from "@/lib/staff-duties";

/** كلّ رفضٍ في شاشتي الدورين ولوحة تكليفهما: ما حدث، ثم ما يُفعل. رمزٌ لا نعرفه يُقال «تعذّر» ولا يُعرض. */
export const DUTY_CODES_COPY = defineCopy("components/staff/duty-codes", {
  ar: {
    account: "افتح حسابي",
    codes: {
      mfa_required: "تحتاج هذه الصفحة التحقّق بخطوتين. فعّله من حسابك أو أدخل رمزه، ثم عد إلى هنا.",
      not_authorised: "هذه الصفحة لمن كلّفته الإدارة بها. إن كان الدور لك فاسأل الإدارة عن تكليفك.",
      not_found: "لم يعد هذا متاحاً. حدّث الصفحة.",
      note_required: "الملاحظة قصيرة. اكتب جملةً واضحة من عشرة أحرفٍ على الأقل.",
      reason_required: "السبب قصير. اكتب جملةً واضحة يفهمها من يراجع بعدك.",
      bad_input: "في الحقول ما لا يصلح. راجعها ثم أعد الإرسال.",
      bad_month: "الشهر غير صالح. اختر شهراً من القائمة.",
      ticket_closed: "أُغلق هذا البلاغ. حدّث الصفحة لترى حاله.",
      child_unknown: "لا ملفّ بهذا الرقم. اكتب رقم الملفّ كاملاً كما جاء في البلاغ.",
      child_missing: "اربط البلاغ بملفّ الطفل أوّلاً.",
      child_frozen: "ملفّ الطفل المربوط مجمّد. ارفع تجميده قبل أن تربط البلاغ بطفلٍ آخر.",
      already_frozen: "الملفّ مجمّد من قبل.",
      not_frozen: "ليس على هذا الملفّ تجميدٌ ترفعه أنت.",
      too_many: "ربطت اليوم أقصى ما يُسمح به من الملفّات. أكمل غداً، أو اسأل الإدارة.",
      escalation_required: "لا يُغلق البلاغ قبل تسجيل التصعيد.",
      own_payment: "هذه دفعتك أنت، فيسجّل استردادها شخصٌ آخر.",
      person_is_org: "لك صلةٌ بالجهة الميدانية صاحبة هذا الملفّ، فيعمل هذه الخطوة شخصٌ آخر.",
      bad_reference: "اكتب مرجع التحويل من 3 أحرفٍ إلى 100.",
      reference_used: "هذا مرجع تحويلٍ آخر. اكتب مرجع التحويل الذي خرج.",
      bad_date: "التاريخ بين يوم وصول الدفعة واليوم.",
      bad_amount: "اكتب المبلغ رقماً، بخانتين بعد الفاصلة على الأكثر.",
      over_due: "هذا أكثر من المطلوب ردّه الآن. حدّث الصفحة لترى المبلغ الصحيح.",
      already_recorded: "سُجّل هذا الاسترداد من قبل، وينتظر تأكيد مدير.",
      bad_duty: "اختر دوراً من الاثنين.",
      person_unknown: "لا حساب مؤكَّداً بهذا البريد. اطلب من صاحبه أن يسجّل ويؤكّد بريده أوّلاً.",
      is_admin: "هذا حساب مدير. الدور المستقلّ لحسابٍ لا يرى ما تراه الإدارة.",
      has_other_role:
        "لهذا الحساب دورٌ آخر في المنصّة يرى به أكثر. استعمل حساباً مستقلاً لهذا الدور.",
      has_duty: "هذا الحساب يحمل أحد الدورين. لا يجتمعان في حسابٍ واحد.",
      not_holder: "هذا الحساب لا يحمل هذا الدور.",
      no_factor: "لم يفعّل صاحب الحساب التحقّق بخطوتين. اطلب منه تفعيله من حسابه أوّلاً.",
      already_asked: "على هذا الحساب طلبٌ ينتظر قراراً. احسمه أوّلاً.",
      same_admin: "أنت من طلب هذا، فيعتمده مديرٌ آخر.",
      failed: "تعذّر التنفيذ. أعد المحاولة بعد قليل.",
    } satisfies Record<DutyCode, string> as Record<DutyCode, string>,
  },
  en: {
    account: "Open my account",
    codes: {
      mfa_required:
        "This page needs two-step verification. Turn it on in your account or enter its code, then come back.",
      not_authorised:
        "This page is for people the admin team assigned to it. If the role is yours, ask them about your assignment.",
      not_found: "This is no longer available. Refresh the page.",
      note_required: "The note is too short. Write a clear sentence of at least ten characters.",
      reason_required:
        "The reason is too short. Write a sentence the next reviewer will understand.",
      bad_input: "Something in the form is not valid. Check it and send again.",
      bad_month: "The month is not valid. Choose one from the list.",
      ticket_closed: "This report is closed. Refresh the page to see its state.",
      child_unknown: "No file has this number. Write the full file number as the report gives it.",
      child_missing: "Link the report to the child's file first.",
      child_frozen:
        "The linked child's file is frozen. Lift the freeze before you link the report to another child.",
      already_frozen: "This file is already frozen.",
      not_frozen: "There is no freeze on this file that you can lift.",
      too_many:
        "You linked the most files allowed today. Continue tomorrow, or ask the admin team.",
      escalation_required: "A report never closes before an escalation is recorded.",
      own_payment: "This is your own payment, so someone else records its refund.",
      person_is_org:
        "You are linked to the field organization behind this file, so someone else takes this step.",
      bad_reference: "Write the transfer reference in 3 to 100 characters.",
      reference_used: "This reference belongs to another transfer. Write the one that left.",
      bad_date: "The date is between the day the payment arrived and today.",
      bad_amount: "Write the amount as a number, with two decimals at most.",
      over_due: "This is more than what is due back now. Refresh the page to see the right amount.",
      already_recorded: "This refund is already recorded and waits for an admin.",
      bad_duty: "Choose one of the two roles.",
      person_unknown:
        "No confirmed account has this email. Ask its owner to sign up and confirm it first.",
      is_admin: "This is an admin account. The separate role is for an account that sees less.",
      has_other_role:
        "This account has another role that sees more. Use a separate account for this one.",
      has_duty: "This account already holds one of the two roles. One account never holds both.",
      not_holder: "This account does not hold this role.",
      no_factor:
        "The owner has not turned on two-step verification. Ask them to turn it on in their account first.",
      already_asked: "A request on this account is waiting for a decision. Settle it first.",
      same_admin: "You made this request, so another admin approves it.",
      failed: "This could not be done. Try again in a moment.",
    } satisfies Record<DutyCode, string> as Record<DutyCode, string>,
  },
});

export const dutyText = (c: { codes: Record<DutyCode, string> }, code: string): string =>
  c.codes[(DUTY_CODES as readonly string[]).includes(code) ? (code as DutyCode) : "failed"];
