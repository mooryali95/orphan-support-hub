import { defineCopy } from "@/lib/locale";

/**
 * ما يُغلقه خبرُ المزوّد أو قرارٌ آخر وحده، وترفض القاعدة إغلاقه بملاحظة: مالٌ وُعد صاحبه بردّه، أو اشتراكٌ ما زال يخصم.
 * هي قائمة `money_issue_closes_itself()` نفسها، ولا يقول شرحٌ «يُغلق البند وحده» إلا فيها (`money-issues.test.ts`).
 */
export const CLOSES_ITSELF = new Set([
  "refund_due",
  "charge_held_month",
  "second_subscription",
  "charge_stop_failed",
]);

/** ما يفعله المدير في كلّ بندٍ ماليّ، بنوعه (`admin_money_issue_kind`). لا نوعَ يقرأ جملة غيره. */
export const MONEY_ISSUE_COPY = defineCopy("components/admin/decisions/money-issues", {
  ar: {
    help: {
      charge_after_end:
        "خُصم من الكافل بعد أن انتهت الكفالة، فلم يُقيَّد ولم يُعِدها، وقلنا له إننا سنرده إليه. رُدّه من لوحة المزوّد، ثم اكتب ما فُعل.",
      currency_mismatch:
        "خُصم من الكافل بعملةٍ غير عملة الكفالة، فلم يُقيَّد. رُدّه من لوحة المزوّد، ثم اكتب ما فُعل.",
      amount_mismatch:
        "خُصم من الكافل غير المبلغ المتّفق عليه، وقُيّد كما وصل. قارنه بما في لوحة المزوّد: إن خُصم أكثر ممّا اتُّفق عليه فرُدّ الزائد وحده من هناك. ثم اكتب ما فُعل.",
      provider_cancel_failed:
        "انتهت الكفالة ولم يؤكّد المزوّد إلغاء اشتراكها، فقد يُخصم من صاحبها. ألغِ الاشتراك من لوحة المزوّد، ثم اكتب ما فُعل.",
      child_exit:
        "غادر الطفل الرعاية وانتهت كفالاته. تأكّد من لوحة المزوّد أن الخصم الشهري توقّف، ثم اكتب ما وجدت. وما دُفع ولم يُرسل له بندٌ وحده هنا: ردّه أو انتظاره يُقرَّر فيه لا في هذا البند.",
      refund_unmatched:
        "وصل خبر ردٍّ من المزوّد ولا دفعة مسجّلة بمرجعه. إن وصلت دفعته لاحقاً طُبّق عليها. وإلا فابحث عن المرجع في لوحة المزوّد، ثم اكتب ما وجدت.",
      dispute_unmatched:
        "نازع صاحب بطاقةٍ خصماً ولا دفعة مسجّلة بمرجعه. إن وصلت دفعته لاحقاً طُبّقت عليها. وإلا فابحث عن المرجع في لوحة المزوّد، ثم اكتب ما وجدت.",
      payment_disputed:
        "المنازعة تُنهي الكفالة وتلغي اشتراكها لدى المزوّد، إلا إن دفع صاحبها شهراً بعدها فلا تُنهيها، والسطر أعلاه يقول أيّهما وقع. إن حكم المزوّد لصالحنا فسجّل كسبها هنا فتعود الدفعة إلى حالها. وإن حكم لصاحب البطاقة فسجّل خسارتها واكتب ما فُعل. ولا تغلق البند قبل حكمه.",
      payment_refunded:
        "رُدّت الدفعة كاملة وصدر إشعار دائن للكافل. الرد وحده لا يُنهي الكفالة: إن كان لإنهائها فألغِ اشتراكها من لوحة المزوّد فتنتهي هنا وحدها، ثم اكتب ما فُعل.",
      guest_extra_charge:
        "خُصم مبلغٌ آخر من بطاقة من دفع بلا حساب، ولا كفالة له تحمله. ودفعتُه الأولى تبقى كما هي. رُدّ هذه الدفعة وحدها من لوحة مزوّد الدفع بمرجعها، ثم اكتب ما فُعل.",
      second_subscription:
        "على هذه الكفالة اشتراكان يُخصم بكلٍّ منهما كل شهر. ألغِ من لوحة المزوّد الاشتراك المذكور أعلاه وحده، ورُدّ ما خُصم به إن طلب صاحبه. لا تُلغِ الآخر: إلغاؤه يُنهي الكفالة. ويُغلق البند وحده حين يتأكّد الإلغاء.",
      event_unapplied:
        "أرسل مزوّد الدفع خبراً عن دفعةٍ أو اشتراك ولم نستطع قيده، ويُعاد كل ساعة حتى يُقيَّد. ابحث في لوحة المزوّد بهذا المرجع: إن كان لكفالةٍ أو دعمٍ عندنا فأبلغ الفريق التقني، وإلا فاكتب ما وجدت، ولا يُعاد بعدها.",
      charge_stop_failed:
        "طلبنا إيقاف الخصم ولم يؤكّد المزوّد أنه توقّف، ويُعاد السؤال كل ساعة. أوقف الاشتراك من لوحة المزوّد (إيقاف لا إلغاء)، ويُغلق البند وحده حين يتوقّف.",
      charge_resume_failed:
        "طلب الكافل متابعة كفالته ولم يعد الخصم. أعد الاشتراك من لوحة المزوّد، ثم اكتب ما فُعل.",
      charge_stop_lifted_quiet:
        "طلبنا إيقاف الخصم ولم يؤكّد المزوّد أنه توقّف، ثم زال سبب إيقافه. لم يُقل للكافل شيء، وتكمل كفالته كما كانت. تأكّد من لوحة المزوّد أن الاشتراك جارٍ، وإن وجدته موقوفاً فأعده منها، ثم اكتب ما وجدت.",
      charge_stop_lifted_told:
        "قيل للكافل إن خصمه الشهري توقّف، ثم عاد لدى المزوّد ولم يؤكّد إيقافه ثانيةً، وقد زال سبب إيقافه. تأكّد من لوحة المزوّد أن الاشتراك موقوف، ثم اكتب ما وجدت. ولا يعود الخصم إلا حين يضغط الكافل «تابع الكفالة».",
      refund_twice:
        "عاد هذا المبلغ إلى الكافل مرّتين: بتحويلٍ من بنكنا، ومن مزوّد الدفع أو بمنازعةٍ لدى بنكه. لم يُقيَّد الثاني ولم يُقل للكافل. تأكّد من كشف الحساب ومن لوحة المزوّد، ثم اكتب ما وجدت وما فُعل. والمنازعة التي لم تُحسم تُسجَّل نتيجتها في بندها هي، ولمن دفع بلا حساب في «دعمٌ بلا حساب يحتاج مراجعة».",
      refund_twice_disputed:
        "عاد هذا المبلغ إلى الكافل مرّتين: بتحويلٍ من بنكنا، وبمنازعةٍ لدى بنكه. لم يُقيَّد الثاني ولم يُقل للكافل. إن حكم المزوّد لصالحنا فسجّل كسبها هنا، فقد عاد الثاني إلينا. وإن حكم لصاحب البطاقة فسجّل خسارتها واكتب ما فُعل لاسترداده. ولا تغلق البند قبل حكمه.",
    } as Record<string, string>,
    /** نوعٌ أضافته القاعدة ولم يصل هذه النسخة: يُقال ذلك، ولا تُستعار جملة غيره. */
    unknown: "لا شرح لهذا البند بعد. اقرأ سطره أعلاه، ولا تغلقه قبل أن يُعالَج المال نفسه.",
    /** إغلاقٌ سبق ثم عاد البند: يومُه، والمبلغُ الذي أُغلق عنده، وما كُتب. */
    closedAt: (day: string, amount: string) => `أغلقه مدير من قبل في ${day} وكان ${amount}، وكتب:`,
    closedOn: (day: string) => `أغلقه مدير من قبل في ${day}، وكتب:`,
    done: "ما فُعل",
    doneHint: "اكتب ما فُعل قبل الإغلاق، من 3 أحرف إلى 1000. يراه المديرون وحدهم.",
    close: "أُغلق: عولج",
    won: "كسبنا المنازعة",
    lost: "خسرنا المنازعة",
    closed: "أُغلق البند",
    wonSaved: "سُجّل كسب المنازعة",
    closeFailed: "تعذّر إغلاق البند. حاول من جديد.",
    stale: "تغيّر ما على الشاشة بعد أن فتحتها، فلم يُسجَّل شيء. حدّثناها. راجع البند ثم أكمل.",
    staleUnread:
      "تغيّر ما على الشاشة بعد أن فتحتها، فلم يُسجَّل شيء. ولم نستطع تحديثها، فما تراه قديم. أعد تحميل الصفحة قبل أن تقرّر.",
    gone: "أُغلق هذا البند قبل أن تكتب. حدّث الصفحة لترى حاله.",
    changed: "تغيّر حال هذا البند بعد أن فتحته، ولا يُغلق باليد الآن. حدّث الصفحة.",
    wonFailed: "تعذّر تسجيل كسب المنازعة. حاول من جديد.",
  },
  en: {
    help: {
      charge_after_end:
        "The sponsor was charged after the sponsorship ended. The charge was not recorded and did not bring the sponsorship back, and we told the sponsor we will return it. Refund it on the provider's dashboard, then write what was done.",
      currency_mismatch:
        "The sponsor was charged in a currency other than the sponsorship's, so the charge was not recorded. Refund it on the provider's dashboard, then write what was done.",
      amount_mismatch:
        "The sponsor was charged an amount other than the agreed one, and it was recorded as it arrived. Compare it with the provider's dashboard: if more than agreed was taken, refund only the difference there. Then write what was done.",
      provider_cancel_failed:
        "The sponsorship ended and the provider has not confirmed cancelling its subscription, so the sponsor may still be charged. Cancel the subscription on the provider's dashboard, then write what was done.",
      child_exit:
        "The child left care and their sponsorships ended. Check on the provider's dashboard that the monthly charge has stopped, then write what you found. Money paid and not sent has its own item here: returning it or waiting is decided there, not in this item.",
      refund_unmatched:
        "The provider reported a refund and no recorded payment has its reference. If its payment arrives later, the refund is applied to it. Otherwise look the reference up on the provider's dashboard, then write what you found.",
      dispute_unmatched:
        "A card holder disputed a charge and no recorded payment has its reference. If its payment arrives later, the dispute is applied to it. Otherwise look the reference up on the provider's dashboard, then write what you found.",
      payment_disputed:
        "A dispute ends the sponsorship and cancels its subscription at the provider, unless the sponsor paid a later month: then it does not end it. The line above says which. If the provider rules for us, record it here and the payment returns to its state. If it rules for the card holder, record the loss and write what was done. Do not close the item before the ruling.",
      payment_refunded:
        "The payment was refunded in full and the sponsor has a credit note. A refund alone does not end the sponsorship: if it was meant to, cancel the subscription on the provider's dashboard and the sponsorship ends here by itself, then write what was done.",
      guest_extra_charge:
        "Another amount was charged to the card of someone who paid without an account, and there is no sponsorship to carry it. Their first payment stays as it is. Refund this charge only, by its reference, on the payment provider's dashboard, then write what was done.",
      second_subscription:
        "Two subscriptions charge this sponsorship every month. On the provider's dashboard cancel only the subscription named above, and refund what it charged if the sponsor asks. Do not cancel the other one: that ends the sponsorship. The item closes by itself once the cancellation is confirmed.",
      event_unapplied:
        "The payment provider sent news of a payment or a subscription and it could not be recorded. It is tried again every hour until it is recorded. Look the reference up on the provider's dashboard: if it belongs to a sponsorship or a support here, tell the technical team. Otherwise write what you found, and it is not tried again.",
      charge_stop_failed:
        "We asked the provider to stop charging and it has not confirmed. The question is repeated every hour. Pause the subscription on the provider's dashboard (pause, not cancel), and the item closes by itself once it stops.",
      charge_resume_failed:
        "The sponsor asked to continue and the charge did not come back. Resume the subscription on the provider's dashboard, then write what was done.",
      charge_stop_lifted_quiet:
        "We asked the provider to stop charging and it never confirmed, then the reason for the stop went away. The sponsor was told nothing and the sponsorship goes on as it was. Check on the provider's dashboard that the subscription is running, resume it there if you find it paused, then write what you found.",
      charge_stop_lifted_told:
        "The sponsor was told that the monthly charge stopped. It then came back at the provider, which has not confirmed stopping it again, and the reason for the stop is gone. Check on the provider's dashboard that the subscription is paused, then write what you found. The charge comes back only when the sponsor presses “Continue the sponsorship”.",
      refund_twice:
        "This amount went back to the sponsor twice: by a transfer from our bank, and by the payment provider or a dispute at their bank. The second one was not recorded and the sponsor was not told. Check the bank statement and the provider's dashboard, then write what you found and what was done. The result of an open dispute is recorded in its own item, or for someone who paid without an account under “Guest support needing review”.",
      refund_twice_disputed:
        "This amount went back to the sponsor twice: by a transfer from our bank, and by a dispute at their bank. The second one was not recorded and the sponsor was not told. If the provider rules for us, record it here: the second amount came back to us. If it rules for the card holder, record the loss and write what was done to get it back. Do not close the item before the ruling.",
    } as Record<string, string>,
    unknown:
      "There is no explanation for this item yet. Read its line above, and do not close it before the money itself is handled.",
    closedAt: (day: string, amount: string) =>
      `An admin closed it before, on ${day}, when it was ${amount}, and wrote:`,
    closedOn: (day: string) => `An admin closed it before, on ${day}, and wrote:`,
    done: "What was done",
    doneHint: "Write what was done before closing, 3 to 1000 characters, seen by admins only.",
    close: "Close: handled",
    won: "We won the dispute",
    lost: "We lost the dispute",
    closed: "The item is closed",
    wonSaved: "The dispute is recorded as won",
    closeFailed: "The item could not be closed. Try again.",
    stale:
      "What is on the screen changed after you opened it, so nothing was recorded. We refreshed it. Check the item, then continue.",
    staleUnread:
      "What is on the screen changed after you opened it, so nothing was recorded. We could not refresh it, so what you see is old. Reload the page before you decide.",
    gone: "This item closed before you wrote. Refresh the page to see where it stands.",
    changed:
      "This item changed after you opened it, and it cannot be closed by hand now. Refresh the page.",
    wonFailed: "Winning the dispute could not be recorded. Try again.",
  },
});
