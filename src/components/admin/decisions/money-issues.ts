import { defineCopy } from "@/lib/locale";

/** ما يفعله المدير في كلّ بندٍ ماليّ، بنوعه. لا نوعَ يقرأ جملة غيره. */
export const MONEY_ISSUE_COPY = defineCopy("components/admin/decisions/money-issues", {
  ar: {
    help: {
      charge_after_end:
        "خُصم من الكافل بعد أن انتهت الكفالة، فلم يُقيَّد ولم يُعِدها، وقلنا له إننا سنرده إليه. رُدّه من لوحة المزوّد، ويُغلق البند وحده حين يصل خبر الرد.",
      currency_mismatch:
        "خُصم من الكافل بعملةٍ غير عملة الكفالة، فلم يُقيَّد. رُدّه من لوحة المزوّد، ويُغلق البند وحده حين يصل خبر الرد.",
      amount_mismatch:
        "خُصم من الكافل غير المبلغ المتّفق عليه، وقُيّد كما وصل. قارنه بما في لوحة المزوّد: إن خُصم أكثر ممّا اتُّفق عليه فرُدّ الزائد وحده من هناك. ثم اكتب ما فُعل.",
      provider_cancel_failed:
        "انتهت الكفالة ولم يؤكّد المزوّد إلغاء اشتراكها، فقد يُخصم من صاحبها. يُعاد الطلب كل ساعة. إن بقي البند فألغِ الاشتراك من لوحة المزوّد، ثم اكتب ما فُعل.",
      child_exit:
        "غادر الطفل الرعاية وانتهت كفالاته. تأكّد من لوحة المزوّد أن الخصم الشهري توقّف، ثم اكتب ما وجدت. وما دُفع ولم يُرسل له بندٌ وحده هنا: ردّه أو انتظاره يُقرَّر فيه لا في هذا البند.",
      refund_unmatched:
        "وصل خبر ردٍّ من المزوّد ولا دفعة مسجّلة بمرجعه. إن وصلت دفعته لاحقاً طُبّق عليها وأُغلق البند وحده. وإلا فابحث عن المرجع في لوحة المزوّد، ثم اكتب ما وجدت.",
      dispute_unmatched:
        "نازع صاحب بطاقةٍ خصماً ولا دفعة مسجّلة بمرجعه. إن وصلت دفعته لاحقاً طُبّقت عليها وأُغلق البند وحده. وإلا فابحث عن المرجع في لوحة المزوّد، ثم اكتب ما وجدت.",
      payment_disputed:
        "المنازعة تُنهي الكفالة وتوقف اشتراكها لدى المزوّد، إلا إن دفع صاحبها شهراً بعدها فتبقى الكفالة ويستمر الخصم، والسطر أعلاه يقول أيّهما وقع. إن حكم المزوّد لصالحنا فسجّل كسبها هنا فتعود الدفعة إلى حالها. وإلا فأغلق البند بما فُعل.",
      payment_refunded:
        "رُدّت الدفعة كاملة وصدر إشعار دائن للكافل. الكفالة باقية ويستمر خصمها: إن كان الرد لإنهائها فألغِ اشتراكها من لوحة المزوّد فتنتهي هنا وحدها، ثم اكتب ما فُعل.",
      refund_due:
        "رُدّ هذا المبلغ من لوحة مزوّد الدفع. يُغلق البند وحده حين يصل خبر الرد من المزوّد، ولا يدخل المبلغ أي تحويل قبل ذلك.",
      guest_extra_charge:
        "خُصم مبلغٌ آخر من بطاقة من دفع بلا حساب، ولا كفالة له تحمله. رُدّ هذه الدفعة وحدها من لوحة مزوّد الدفع بمرجعها، ويُغلق البند وحده حين يصل خبر الرد. ودفعتُه الأولى تبقى كما هي.",
      second_subscription:
        "دفع الكافل صفحتين لكفالةٍ واحدة، فعليها اشتراكان يُخصم بكلٍّ منهما كل شهر. ألغِ من لوحة المزوّد الاشتراك المذكور أعلاه وحده، ورُدّ ما خُصم به إن طلب صاحبه. لا تُلغِ الأوّل: إلغاؤه يُنهي الكفالة. وإن انتهت الكفالة قبل ذلك طلبنا نحن إلغاءه كل ساعة. ويُغلق البند وحده حين يتأكّد الإلغاء.",
      event_unapplied:
        "أرسل مزوّد الدفع خبراً عن دفعةٍ أو اشتراك ولم نستطع قيده، ويُعاد كل ساعة ويُغلق البند وحده حين يُقيَّد. ابحث في لوحة المزوّد بهذا المرجع: إن كان لكفالةٍ أو دعمٍ عندنا فأبلغ الفريق التقني، وإلا فاكتب ما وجدت، ولا يُعاد بعدها.",
      charge_stop_failed:
        "طلبنا إيقاف الخصم ولم يؤكّد المزوّد أنه توقّف، ويُعاد السؤال كل ساعة. أوقف الاشتراك من لوحة المزوّد (إيقاف لا إلغاء)، ويُغلق البند وحده حين يتوقّف.",
      charge_resume_failed:
        "طلب الكافل متابعة كفالته ولم يعد الخصم. أعد الاشتراك من لوحة المزوّد، ويُغلق البند وحده حين يعود.",
    } as Record<string, string>,
    /** نوعٌ أضافته القاعدة ولم يصل هذه النسخة: يُقال ذلك، ولا تُستعار جملة غيره. */
    unknown: "لا شرح لهذا البند بعد. اقرأ سطره أعلاه، ولا تغلقه قبل أن يُعالَج المال نفسه.",
    done: "ما فُعل",
    doneHint: "اكتب ما فُعل قبل الإغلاق، من 3 أحرف إلى 1000. يراه المديرون وحدهم.",
    close: "أُغلق: عولج",
    won: "كسبنا المنازعة",
    closed: "أُغلق البند",
    wonSaved: "سُجّل كسب المنازعة وعادت الدفعة",
    closeFailed: "تعذّر إغلاق البند. حاول من جديد.",
    wonFailed: "تعذّر تسجيل كسب المنازعة. حاول من جديد.",
  },
  en: {
    help: {
      charge_after_end:
        "The sponsor was charged after the sponsorship ended. The charge was not recorded and did not bring the sponsorship back, and we told the sponsor we will return it. Refund it on the provider's dashboard, and the item closes by itself when the refund arrives.",
      currency_mismatch:
        "The sponsor was charged in a currency other than the sponsorship's, so the charge was not recorded. Refund it on the provider's dashboard, and the item closes by itself when the refund arrives.",
      amount_mismatch:
        "The sponsor was charged an amount other than the agreed one, and it was recorded as it arrived. Compare it with the provider's dashboard: if more than agreed was taken, refund only the difference there. Then write what was done.",
      provider_cancel_failed:
        "The sponsorship ended and the provider has not confirmed cancelling its subscription, so the sponsor may still be charged. The request is repeated every hour. If the item stays, cancel the subscription on the provider's dashboard, then write what was done.",
      child_exit:
        "The child left care and their sponsorships ended. Check on the provider's dashboard that the monthly charge has stopped, then write what you found. Money paid and not sent has its own item here: returning it or waiting is decided there, not in this item.",
      refund_unmatched:
        "The provider reported a refund and no recorded payment has its reference. If its payment arrives later, the refund is applied to it and the item closes by itself. Otherwise look the reference up on the provider's dashboard, then write what you found.",
      dispute_unmatched:
        "A card holder disputed a charge and no recorded payment has its reference. If its payment arrives later, the dispute is applied to it and the item closes by itself. Otherwise look the reference up on the provider's dashboard, then write what you found.",
      payment_disputed:
        "A dispute ends the sponsorship and stops its subscription at the provider, unless the sponsor paid a later month: then the sponsorship stays and keeps being charged. The line above says which. If the provider rules for us, record it here and the payment returns to its state. Otherwise close the item with what was done.",
      payment_refunded:
        "The payment was refunded in full and the sponsor has a credit note. The sponsorship is still on and keeps being charged: if the refund was meant to end it, cancel its subscription on the provider's dashboard and it ends here by itself, then write what was done.",
      refund_due:
        "Refund this amount on the payment provider's dashboard. The item closes by itself when the provider reports the refund, and the amount enters no transfer before that.",
      guest_extra_charge:
        "Another amount was charged to the card of someone who paid without an account, and there is no sponsorship to carry it. Refund this charge only, by its reference, on the payment provider's dashboard. The item closes by itself when the refund arrives, and their first payment stays as it is.",
      second_subscription:
        "The sponsor paid two pages for one sponsorship, so two subscriptions charge it every month. On the provider's dashboard cancel only the subscription named above, and refund what it charged if the sponsor asks. Do not cancel the first one: that ends the sponsorship. If the sponsorship ends before that, we ask for its cancellation ourselves every hour. The item closes by itself once the cancellation is confirmed.",
      event_unapplied:
        "The payment provider sent news of a payment or a subscription and it could not be recorded. It is tried again every hour, and the item closes by itself once it is recorded. Look the reference up on the provider's dashboard: if it belongs to a sponsorship or a support here, tell the technical team. Otherwise write what you found, and it is not tried again.",
      charge_stop_failed:
        "We asked the provider to stop charging and it has not confirmed. The question is repeated every hour. Pause the subscription on the provider's dashboard (pause, not cancel), and the item closes by itself once it stops.",
      charge_resume_failed:
        "The sponsor asked to continue and the charge did not come back. Resume the subscription on the provider's dashboard, and the item closes by itself once it is back.",
    } as Record<string, string>,
    unknown:
      "There is no explanation for this item yet. Read its line above, and do not close it before the money itself is handled.",
    done: "What was done",
    doneHint: "Write what was done before closing, 3 to 1000 characters, seen by admins only.",
    close: "Close: handled",
    won: "We won the dispute",
    closed: "The item is closed",
    wonSaved: "The dispute is recorded as won and the payment is back",
    closeFailed: "The item could not be closed. Try again.",
    wonFailed: "Winning the dispute could not be recorded. Try again.",
  },
});
