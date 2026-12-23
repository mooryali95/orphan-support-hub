import { defineCopy } from "@/lib/locale";

/**
 * «أين الطريق» في اللوحين اللذين لا يُحمَّلان إلا حين يُفتحان: معتمِدان لا واحد في الإعداد، ومبلغٌ وُعد صاحبه بردّه في
 * «المحجوز». هنا لا في `copy.ts`، فلا يثقل بها أوّل فتحٍ لصفحة التحويلات.
 */
export const TRANSFER_WAYS_COPY = defineCopy("components/admin/transfers/ways", {
  ar: {
    twoApprovers:
      "سمِّ معتمِدَين. المال الذي يعيده البنك لا يُرسل ثانيةً باعتماد من طلب إعادته، فإن كان وحده وقف حتى يُفعَّل إعدادٌ جديد.",
    oneApprover:
      "معتمِدٌ واحد: مالٌ يعيده البنك لن يُرسل ثانيةً حتى يُفعَّل إعدادٌ جديد فيه معتمِدٌ ثانٍ.",
    askAgain: "اطلب قرار الشهر من جديد",
    askAgainLead:
      "قيل لصاحب الكفالة إن هذا المبلغ يُرد إليه. يجيب مديرٌ غير من وعد بالرد: يُرسل إلى الطفل، أو يبقى محفوظاً، أو يبقى الرد. ويصل الكافلَ سطرٌ واحد إن تغيّر القرار.",
    askedAgain: "طُلب قرار الشهر من جديد. يجيبه مديرٌ آخر في صندوق القرارات.",
    liftAsked:
      "وُعد صاحبها بالرد، وطُلب قرار الشهر من جديد. ينتظر الجواب في صندوق القرارات من مديرٍ غير من وعد.",
    liftRecorded:
      "سُجّل أن المبلغ خرج من البنك إلى صاحبه. يؤكّده مديرٌ آخر في صندوق القرارات، أو يقول إنه لم يخرج.",
  },
  en: {
    twoApprovers:
      "Name two approvers. Money that the bank returns is not sent again on the approval of whoever asked for its return. With only one, it stops until new settings are activated.",
    oneApprover:
      "One approver: money that the bank returns cannot be sent again until new settings with a second approver are activated.",
    askAgain: "Ask for the month to be decided again",
    askAgainLead:
      "The sponsor was told that this amount goes back to them. An admin other than the one who promised it answers: send it to the child, keep it held, or keep the refund. The sponsor gets one line if the decision changes.",
    askedAgain:
      "The month was sent to be decided again. Another admin answers in the decision inbox.",
    liftAsked:
      "A refund was promised to its owner, and the month was sent to be decided again. An admin other than the one who promised it answers in the decision inbox.",
    liftRecorded:
      "The amount is recorded as sent back to its owner from the bank. Another admin confirms it in the decision inbox, or says it never left.",
  },
});
