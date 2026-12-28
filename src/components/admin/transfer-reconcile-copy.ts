import { defineCopy } from "@/lib/locale";

/** مطابقة تحويل الكافل بكشف البنك: شخصان، والأوّل يُسجّل ولا يُفعِّل، فلا يُقال له غير ذلك. */
export const RECONCILE_COPY = defineCopy("components/admin/transfer-reconcile", {
  ar: {
    notWaiting: "هذه الكفالة لا تنتظر تحويلاً بنكياً.",
    two: "يطابقه مديران: الأوّل يُسجّل ما في كشف البنك، والثاني يقرأ الكشف بنفسه ويؤكّد.",
    second:
      "سجّل مديرٌ آخر هذا التحويل من كشف البنك. اقرأ الكشف بنفسك واكتب ما فيه: إن طابق ما سجّله بدأت الكفالة.",
    // كفل الطفلَ غيرُه أو حجزه، أو أُغلق طلبه
    back2:
      "لن تبدأ بهذا التحويل كفالة: لم يبق لها مكانٌ عند الطفل، أو أُغلق طلبها. سجّل ما وصل ليُردّ إلى صاحبه.",
    // غيره عند الطفل الآن، ولم يُؤكَّد هذا التحويل بعد
    other:
      "لغيره الآن مكانٌ عند هذا الطفل. تبدأ كفالة صاحب التحويل إن وصل ماله قبل انتهاء مهلته، وإلا يُردّ إليه.",
    otherStarts: "غيره يدفع لهذا الطفل الآن. إن أكّدت بدأت هذه الكفالة، ويُردّ إلى الآخر ما يدفعه.",
    secondBack:
      "سجّل مديرٌ آخر هذا التحويل من كشف البنك. اقرأ الكشف بنفسك واكتب ما فيه: إن طابق ما سجّله قُيّد المبلغ ليُردّ إلى صاحبه.",
    mineBack: "سجّلتَ هذا التحويل من كشف البنك. يؤكّده الآن مديرٌ آخر من كشفه، ثم يُردّ إلى صاحبه.",
    mine: "سجّلتَ هذا التحويل من كشف البنك. يؤكّده الآن مديرٌ آخر من كشفه، ثم تبدأ الكفالة ويُبلَّغ الكافل.",
    sponsor: "الكافل",
    email: "بريده",
    child: "الطفل",
    expected: "المتوقَّع",
    reference: "مرجع الكافل",
    since: "تعهّد في",
    amount: (cur: string) => `المبلغ المستلَم (${cur})`,
    on: "تاريخ القيد في الحساب",
    bankRef: "المرجع البنكي (من كشف الحساب)",
    differs: (got: string, want: string) => `المستلَم ${got} يخالف المتوقَّع ${want}.`,
    accept: "أقرّ بالفرق وأقيّد ما وصل فعلاً",
    note: "ملاحظة (اختيارية)",
    noteNeeded: "ملاحظة (إلزامية مع الفرق)",
    record: "سجّل ما في كشف البنك",
    confirm: "أكّد الاستلام وابدأ الكفالة",
    confirmBack: "أكّد الاستلام ليُردّ إلى صاحبه",
    recordTitle: (name: string) => `تسجيل تحويلٍ لكفالة ${name}؟`,
    confirmTitle: (name: string) => `بدء كفالة ${name}؟`,
    confirmTitleBack: "تأكيد تحويلٍ يُردّ إلى صاحبه؟",
    recordText: (money: string, on: string, ref: string, who: string) =>
      `يُسجَّل ${money} بتاريخ ${on} بالمرجع ${ref} من ${who}. لا تبدأ الكفالة بعد: يؤكّده مديرٌ آخر بالقيم نفسها من كشف البنك. راجعها الآن، فلا تُصحَّح بعد تسجيلها من هذه الشاشة.`,
    confirmText: (money: string, on: string, ref: string, who: string) =>
      `يُقيَّد ${money} بتاريخ ${on} بالمرجع ${ref} من ${who}، وتبدأ الكفالة ويُبلَّغ الكافل. لا يُتراجع عن القيد إلا بردٍّ مسجَّل.`,
    confirmTextBack: (money: string, on: string, ref: string, who: string) =>
      `يُقيَّد ${money} بتاريخ ${on} بالمرجع ${ref} من ${who}، ولا تبدأ به كفالة. يُبلَّغ صاحبه أنه سيُردّ إليه، ويظهر ردُّه في صندوق القرارات.`,
    back: "رجوع",
    yesRecord: "نعم، سجّل",
    yesConfirm: "نعم، أكّد",
    recorded: "سُجّل التحويل، ويؤكّده مديرٌ آخر بالقيم نفسها",
    confirmed: "طُوبق التحويل وبدأت الكفالة",
    returned: "طُوبق التحويل، وردُّه إلى صاحبه في صندوق القرارات",
    withdraw: "هذا التحويل ليس لصاحب هذا الطلب؟ اسحب التسجيل",
    withdrawLead: "يُسحب ما سُجّل من كشف البنك، ويعود الطلب كما كان. ثم سجّله على طلب صاحبه.",
    withdrawYes: "اسحب التسجيل",
    withdrawn: "سُحب التسجيل، وعاد الطلب كما كان",
    end: "لم يصل منه شيء؟ أغلق الطلب",
    endLead:
      "يُغلق الطلب ويُبلَّغ صاحبه أن لا شيء مطلوبٌ منه. وإن وصل منه مالٌ بعد ذلك يُسجَّل ويُردّ إليه.",
    endYes: "أغلق الطلب",
    ended: "أُغلق الطلب وأُبلغ صاحبه",
    errors: {
      same_person: "سجّلتَ هذا التحويل، فيؤكّده مديرٌ آخر.",
      not_authorised: "لا تملك صلاحية تأكيد التحويل.",
      differs: "المبلغ المستلَم يخالف المتوقَّع. أقِرّ بالفرق واكتب ملاحظة.",
      ref_used: "هذا المرجع البنكي مُطابَقٌ سلفاً على تحويلٍ آخر.",
      not_waiting: "لم تعد هذه الكفالة تنتظر تحويلاً بنكياً: بدأت أو أُلغيت.",
      not_same: "ما كتبتَه يخالف ما سجّله المدير الأوّل من كشف البنك. راجع الكشف معه.",
      bad_values: "تحقّق من المبلغ والعملة وتاريخ القيد والمرجع.",
      failed: "تعذّر تأكيد التحويل. حاول من جديد.",
    },
  },
  en: {
    notWaiting: "This sponsorship is not waiting for a bank transfer.",
    two: "Two admins match it: the first records what the bank statement says, the second reads the statement for themselves and confirms.",
    second:
      "Another admin recorded this transfer from the bank statement. Read the statement yourself and write what it says: if it matches what they recorded, the sponsorship starts.",
    back2:
      "No sponsorship will start with this transfer: no place is left for it with the child, or the request was closed. Record what arrived so it goes back to its sender.",
    other:
      "Someone else has a place with this child now. The sponsorship starts only if this money arrived before its sender's time ran out. Otherwise it goes back to them.",
    otherStarts:
      "Someone else is paying for this child now. If you confirm, this sponsorship starts and what the other person pays goes back to them.",
    secondBack:
      "Another admin recorded this transfer from the bank statement. Read the statement yourself and write what it says: if it matches what they recorded, the amount is entered so it goes back to its sender.",
    mineBack:
      "You recorded this transfer from the bank statement. Another admin now confirms it from the statement, then it goes back to its sender.",
    mine: "You recorded this transfer from the bank statement. Another admin now confirms it from the statement, then the sponsorship starts and the sponsor is told.",
    sponsor: "Sponsor",
    email: "Their email",
    child: "Child",
    expected: "Expected",
    reference: "Sponsor's reference",
    since: "Pledged on",
    amount: (cur: string) => `Amount received (${cur})`,
    on: "Date on the account",
    bankRef: "Bank reference (from the statement)",
    differs: (got: string, want: string) => `Received ${got}, expected ${want}.`,
    accept: "I accept the difference and record what arrived",
    note: "Note (optional)",
    noteNeeded: "Note (required with a difference)",
    record: "Record what the statement says",
    confirm: "Confirm the receipt and start the sponsorship",
    confirmBack: "Confirm the receipt so it goes back to its sender",
    recordTitle: (name: string) => `Record a transfer for the sponsorship of ${name}?`,
    confirmTitle: (name: string) => `Start the sponsorship of ${name}?`,
    confirmTitleBack: "Confirm a transfer that goes back to its sender?",
    recordText: (money: string, on: string, ref: string, who: string) =>
      `${money} dated ${on} is recorded with the reference ${ref} from ${who}. The sponsorship does not start yet: another admin confirms it with the same values from the bank statement. Check them now, they cannot be corrected from this screen once recorded.`,
    confirmText: (money: string, on: string, ref: string, who: string) =>
      `${money} dated ${on} is entered with the reference ${ref} from ${who}, the sponsorship starts and the sponsor is told. It can be undone only by a recorded refund.`,
    confirmTextBack: (money: string, on: string, ref: string, who: string) =>
      `${money} dated ${on} is entered with the reference ${ref} from ${who}, and no sponsorship starts with it. The sender is told it will be returned, and the refund appears in the decision inbox.`,
    back: "Back",
    yesRecord: "Yes, record",
    yesConfirm: "Yes, confirm",
    recorded: "The transfer is recorded, and another admin confirms it with the same values",
    confirmed: "The transfer is matched and the sponsorship has started",
    returned: "The transfer is matched, and its refund is in the decision inbox",
    withdraw: "Not this sponsor's transfer? Withdraw the record",
    withdrawLead:
      "What was recorded from the bank statement is withdrawn and the request returns to what it was. Then record the transfer on its sender's request.",
    withdrawYes: "Withdraw the record",
    withdrawn: "The record is withdrawn and the request is as it was",
    end: "Nothing arrived? Close the request",
    endLead:
      "The request is closed and its sponsor is told that nothing is asked of them. If money arrives from them later, it is recorded and returned.",
    endYes: "Close the request",
    ended: "The request is closed and its sponsor was told",
    errors: {
      same_person: "You recorded this transfer, so another admin confirms it.",
      not_authorised: "You are not allowed to confirm transfers.",
      differs:
        "The amount received differs from the expected one. Accept the difference and write a note.",
      ref_used: "This bank reference is already matched to another transfer.",
      not_waiting:
        "This sponsorship no longer waits for a bank transfer: it started or was cancelled.",
      not_same:
        "What you wrote differs from what the first admin recorded from the bank statement. Check the statement with them.",
      bad_values: "Check the amount, the currency, the date and the reference.",
      failed: "The transfer could not be confirmed. Try again.",
    },
  },
});
