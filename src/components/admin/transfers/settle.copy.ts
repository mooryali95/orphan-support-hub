import { defineCopy, pluralOf } from "@/lib/locale";
import type { Waits } from "@/lib/transfers";

/** الخطوة التالية، وما وصل، والنقص، والتسليم الثاني: تُحمَّل مع التحويل حين يُفتح، لا مع القائمة. */
export const SETTLE_COPY = defineCopy("components/admin/transfers/settle", {
  ar: {
    next: {
      refresh: {
        title: "حدّث القائمة أولاً",
        text: "تغيّرت الدفعات بعد أن جُهّزت القائمة: دفعةٌ جديدة صارت جاهزة، أو دفعةٌ رُدّت أو حُجزت.",
        button: "حدّث القائمة",
        done: "حُدّثت القائمة. راجع المجموع ثم أرسلها.",
      },
      submit: {
        title: "راجع القائمة ثم أرسلها للاعتماد",
        text: "اقرأ المجموع وكم طفلاً وشهراً فيه، وما بقي خارج القائمة ولماذا. بعد الإرسال يراجعها شخصٌ آخر.",
        button: "أرسل للاعتماد",
        done: "أُرسلت للاعتماد. لا تتغيّر القائمة ما دامت تنتظر.",
      },
      send_back: {
        title: "أعد القائمة، لا تعتمدها",
        text: "تغيّر بعض دفعاتها بعد الإرسال. أعدها إلى من جهّزها ليحدّثها، ولا تحوّل من البنك الآن.",
      },
      authorise: {
        title: "راجع ثم اعتمد",
        text: "هذه الخطوة لا رجوع عنها: من لحظة الاعتماد تُقفل القائمة فلا تُعدَّل ولا تُلغى. حوّل من البنك بعد الاعتماد لا قبله، ثم عد وسجّل التحويل هنا.",
        button: "اعتمد القائمة",
        done: "اعتُمدت وأُقفلت القائمة. حوّل الآن من البنك، ثم سجّل التحويل هنا.",
      },
      record: {
        title: "حوّل من البنك، ثم سجّل ما في إشعاره",
        text: "اكتب ما في إشعار البنك كما هو. لا يُقبل مبلغٌ يختلف عن المجموع.",
        button: "سجّل التحويل",
        done: "سُجّل التحويل، وظهرت القائمة للجهة الميدانية.",
      },
      record_for: {
        title: "سجّل التحويل عمّن اعتمده",
        text: "من اعتمد هذه القائمة لم يعد يستطيع تسجيلها. انظر أولاً في كشف البنك: إن خرج المال فسجّل ما في إشعاره، ولا تحوّله مرّةً ثانية.",
      },
      recheck: {
        title: "هل خرج المال من البنك؟",
        text: "اعتمدتَ هذه القائمة، ثم سُجّل أن المال لم يخرج. انظر في كشف البنك قبل أن تختار، فلا يخرج المال مرّتين.",
      },
      accept: {
        title: "راجع المبلغ الذي وصل الجهة، ثم اقبله",
        text: "",
      },
      shortfall: {
        title: "نصيب طفلٍ ناقص",
        text: "لا تُرسل دفعة الطفل من جديد حتى يُحسب نصيبه كلّه. إن عاد الباقي إلى حساب الندوة فسجّله، وإن كان لن يعود (رسم بنكٍ مثلاً) أو لم يصل منه شيء فسجّله نقصاً تتحمّله الندوة.",
      },
      child_left: {
        title: "طفلٌ لم يعد عند الجهة، فيعود نصيبه",
        text: "حين يصل المبلغ إلى حساب الندوة سجّله عند سطر الطفل أدناه، ويؤكّده شخصٌ آخر.",
      },
      confirm: {
        title: "افتح كلّ إيصال، ثم أكّد وصوله",
        text: "اقرأ في الصورة المبلغ والتاريخ والتوقيع. لا يُؤكَّد طفلٌ قبل فتح إيصاله، ولا زرّ يؤكّد الكلّ.",
      },
      absent: {
        title: "لم تصل الجهة إلى أسرة: أيُنتظر لها؟",
        text: "لا إيصال هنا ليُفتح. إن كان المبلغ يبقى عند الجهة حتى تصل إلى الأسرة فاقبل ذلك عند سطر الطفل. وإن كان يعود فيسجّل أحد المعتمِدين عودته.",
      },
      decide_return: {
        title: "مالٌ عاد من الجهة، يلزم تأكيدك",
        text: "انظر في كشف البنك: هل وصل المبلغ بهذا الرقم؟ أكّده إن وصل، وارفضه إن لم يصل.",
      },
      decide_shortfall: {
        title: "نقصٌ لن يعود، يلزمه قرارك",
        text: "نصيب طفلٍ ناقص، وقال غيرك إن ما نقص منه لن يعود. موافقتك تعني أن الندوة تتحمّله، ولذلك يقرّره شخصٌ غير من اقترحه.",
      },
      remainder: {
        title: "بقي من المبلغ شيءٌ لم يُحسب",
        text: "سُجّل كلّ طفل، وبقي هذا المبلغ. حين تراه في كشف البنك عائداً إلى حساب الندوة سجّله هنا، فيُغلق التحويل.",
      },
      wait_submit: { title: "تنتظر من يرسلها للاعتماد", text: "" },
      wait_authorise: { title: "تنتظر الاعتماد", text: "" },
      wait_record: {
        title: "اعتُمدت، وتنتظر التحويل من البنك",
        text: "من اعتمدها يحوّل من البنك ثم يسجّل.",
      },
      wait_received: {
        title: "تنتظر أن تسجّل الجهة وصول المبلغ",
        text: "ترى الجهة القائمة في صفحتها الآن. إن طال الأمر فتواصل معها.",
      },
      wait_handover: {
        title: "تسلّم الجهة الأسر الآن",
        text: "يظهر كلّ طفلٍ هنا للتأكيد فور أن تسجّل الجهة إيصاله.",
      },
      wait_confirm: { title: "إيصالاتٌ تنتظر من يؤكّدها", text: "" },
      wait_absent: {
        title: "أسرةٌ لم تصل الجهة إليها، وينتظر مبلغها قراراً",
        text: "يقبل أحد المؤكِّدين أن يبقى المبلغ عند الجهة، أو يسجّل أحد المعتمِدين أنه عاد.",
      },
      wait_return: {
        title: "مالٌ عائد ينتظر التأكيد",
        text: "يؤكّده شخصٌ غير من سجّله.",
      },
      wait_shortfall: {
        title: "نقصٌ لن يعود، ينتظر القرار",
        text: "يقرّره شخصٌ غير من اقترحه.",
      },
      wait_remainder: {
        title: "بقي من المبلغ شيءٌ لم يُحسب",
        text: "يسجّل أحد المعتمِدين عودته حين يصل إلى حساب الندوة، أو يسجّله نقصاً لن يعود.",
      },
      wait_accept: {
        title: "ينتظر من يقبل المبلغ الذي وصل الجهة",
        text: "",
      },
      settings_changed: {
        title: "تغيّر إعداد التحويل",
        text: "جُهّزت هذه القائمة بإعدادٍ قديم، فتُلغى ثم تُجهَّز من جديد بالإعداد الحالي.",
      },
      closed: { title: "اكتمل هذا التحويل", text: "كلّ ما وصل الجهة محسوب." },
      cancelled: {
        title: "أُلغيت هذه القائمة",
        text: "لم يخرج مالٌ منها، وعادت دفعاتها جاهزةً لتحويلٍ جديد.",
      },
    },
    arrived: {
      short: "وصل الجهةَ أقلّ ممّا أُرسل إليها، ولا يُغلق التحويل حتى يُقبل هذا الفرق.",
      doubt: {
        far: "وصل المبلغ بعملةٍ أخرى بسعرٍ بعيدٍ عن سعر المنصّة.",
        no_rate: "وصل المبلغ بعملةٍ لا سعر لها عندنا.",
        writer: "كتب سعر المنصّة شخصٌ له يدٌ في هذا التحويل، فلا يُقاس به وحده.",
        jump: "تغيّر سعر المنصّة لهذه العملة تغيّراً كبيراً عن سعرها قبله، فلا يُقاس به وحده.",
      },
      waits: "ومنه يُحسب نصيب كلّ طفل، فلا يُؤكَّد تسليمٌ حتى يُقبل.",
      sent: "أُرسل إلى الجهة",
      got: "سجّلت الجهة أنه وصل",
      missing: "الفرق",
      rate: "السعر الذي وصل به",
      platform: "سعر المنصّة",
      platformOn: (day: string) => `يوم ${day}`,
      noPlatform: "لا سعر عندنا لهذه العملة",
      would: "وبسعر المنصّة كان يصل",
      gap: "الفرق عن سعر المنصّة",
      less: (here: string, sent: string, percent: number) =>
        `أقلّ بـ${here}، أي ${sent} (${percent}%)`,
      over: (here: string, sent: string, percent: number) =>
        `أكثر بـ${here}، أي ${sent} (${percent}%)`,
      same: "لا فرق",
      rateBy: "كتب سعر المنصّة",
      check:
        "اطلب من الجهة إشعار البنك وقارنه بهذه الأرقام. إن لم يطابقها فلا تقبل، واطلب من الجهة أن تصحّح ما سجّلته في صفحتها.",
      whyYou: "يُطلب هذا منك لأنك لم تشارك في هذا التحويل: من أرسل المال لا يقبل وحده ما نقص منه.",
      whyOther:
        "يقبله مشرفٌ في الإدارة لم يشارك في هذا التحويل، بعد أن يرى إشعار البنك: من أرسل المال لا يقبل وحده ما نقص منه.",
      button: "طابقتُ الإشعار، أقبل المبلغ",
      lead: "يُحسب نصيب كلّ طفلٍ من المبلغ الذي وصل، ثم تُؤكَّد الإيصالات عليه.",
      yes: "اقبل المبلغ",
      reason: "ماذا رأيت في إشعار البنك؟",
      done: "قُبل المبلغ الذي وصل الجهة.",
      by: "قبِله",
    },
    shortfall: {
      button: "الباقي لن يعود",
      lead: (amount: string) =>
        `يُسجَّل نقصٌ قدره ${amount} تتحمّله الندوة. يوافق عليه شخصٌ آخر، ثم تصير دفعة الطفل جاهزةً لتُرسل من جديد.`,
      yes: "سجّل النقص",
      reason: "لماذا لن يعود الباقي؟",
      saved: "سُجّل النقص، وينتظر موافقة شخصٍ آخر.",
    },
    why: {
      over: "سُلّم لأسرةٍ أكثر من نصيبها، فيُحسب نصيب الباقين ممّا بقي.",
      lowered: "أنقصت الجهة المبلغ الذي سجّلت أنه وصل، فتُحسب الأنصبة من جديد.",
      late: "وصل الجهةَ مالٌ آخر بعد أن اكتمل التحويل، فتُحسب الأنصبة من جديد.",
    } as Record<Exclude<Waits, "short" | "rate">, string>,
    until: "ولا يُغلق التحويل حتى يُقبل المبلغ.",
    same: "قُبل هذا المبلغ نفسه من قبل، ويُسأل عنه ثانيةً لما كُتب بعده.",
    before: "كان المكتوب قبله",
    over: (line: number, handed: string, share: string) =>
      `السطر ${line}: سُلّم له ${handed}، ونصيبه ${share}.`,
    less: pluralOf(
      {
        one: "وينقص بذلك نصيب طفلٍ واحد.",
        two: "وينقص بذلك نصيب طفلين.",
        few: "وينقص بذلك نصيب {0} أطفال.",
        many: "وينقص بذلك نصيب {0} طفلاً.",
        other: "وينقص بذلك نصيب {0} طفل.",
      },
      0,
      "ar",
    ),
    empty: pluralOf(
      {
        one: "ولا يبقى لطفلٍ واحد شيء: بعد القبول يقترح المعتمِد نقصه، ويقرّه شخصٌ آخر.",
        two: "ولا يبقى لطفلين شيء: بعد القبول يقترح المعتمِد نقصهما، ويقرّه شخصٌ آخر.",
        few: "ولا يبقى لـ{0} أطفال شيء: بعد القبول يقترح المعتمِد نقصهم، ويقرّه شخصٌ آخر.",
        many: "ولا يبقى لـ{0} طفلاً شيء: بعد القبول يقترح المعتمِد نقصهم، ويقرّه شخصٌ آخر.",
        other: "ولا يبقى لـ{0} طفل شيء: بعد القبول يقترح المعتمِد نقصهم، ويقرّه شخصٌ آخر.",
      },
      0,
      "ar",
    ),
    none: "لم يصل من نصيبه شيء، فلا تُنتظر أسرته.",
    noneButton: "سجّل أن نصيبه لم يصل",
    noneLead:
      "تتحمّل الندوة هذا النصيب. يوافق عليه شخصٌ آخر، ثم تصير دفعة الطفل جاهزةً لتُرسل من جديد.",
    noneWhy: "لماذا لم يصل نصيبه؟",
    noneOf: (line: number) => `لم يصل من نصيب السطر ${line} شيء`,
    more: (amount: string) => `بقي للأسرة ${amount} لم يُسلَّم بعد.`,
    part: (day: string, amount: string) => `وقبله: سُلّم ${amount} في ${day}.`,
    partSlip: "افتح إيصاله",
  },
  en: {
    next: {
      refresh: {
        title: "Refresh the list first",
        text: "Payments changed after the list was prepared: a new one became ready, or one was refunded or held.",
        button: "Refresh the list",
        done: "The list is refreshed. Check the total, then submit it.",
      },
      submit: {
        title: "Check the list, then submit it for approval",
        text: "Read the total, how many children and months it holds, and what stayed out and why. After that another person reviews it.",
        button: "Submit for approval",
        done: "Submitted for approval. The list does not change while it waits.",
      },
      send_back: {
        title: "Return the list, do not authorise it",
        text: "Some of its payments changed after submission. Return it to the person who prepared it, and do not make the bank transfer now.",
      },
      authorise: {
        title: "Check, then authorise",
        text: "This step cannot be undone: once authorised, the list is locked and can no longer be edited or cancelled. Make the bank transfer after you authorise, not before, then come back and record it here.",
        button: "Authorise the list",
        done: "Authorised and locked. Make the bank transfer now, then record it here.",
      },
      record: {
        title: "Make the bank transfer, then record its advice",
        text: "Enter what the bank advice says, exactly. An amount different from the total is refused.",
        button: "Record the transfer",
        done: "Recorded. The field organization can see the list now.",
      },
      record_for: {
        title: "Record the transfer for the person who authorised it",
        text: "The person who authorised this list can no longer record it. Look at the bank statement first: if the money left, enter what the advice says and do not send it a second time.",
      },
      recheck: {
        title: "Did the money leave the bank?",
        text: "You authorised this list, then it was recorded that the money did not leave. Look at the bank statement before you choose, so the money does not leave twice.",
      },
      accept: {
        title: "Check the amount that reached the organization, then accept it",
        text: "",
      },
      shortfall: {
        title: "A child's share is short",
        text: "The child's payment is not sent again until the whole share is accounted for. If the rest came back to WAMY's account, record it. If it never will (a bank charge, for example), or nothing of it arrived, record it as a shortfall that WAMY bears.",
      },
      child_left: {
        title: "A child is no longer with the organization, so the share comes back",
        text: "When the money reaches WAMY's account, record it at the child's line below. Someone else confirms it.",
      },
      confirm: {
        title: "Open each slip, then confirm receipt",
        text: "Read the amount, the date and the signature in the photo. No child is confirmed before their slip is opened, and there is no button that confirms them all.",
      },
      absent: {
        title: "A family was not reached: should the money wait for it?",
        text: "There is no slip to open here. If the money stays with the organization until the family is reached, accept that at the child's line. If it comes back, one of the approvers records its return.",
      },
      decide_return: {
        title: "Money came back, and needs your confirmation",
        text: "Look at the bank statement: did this amount arrive under this reference? Confirm it if it did, refuse it if it did not.",
      },
      decide_shortfall: {
        title: "Money that will not come back needs your decision",
        text: "A child's share is short, and someone recorded that what is missing will not come back. Agreeing means WAMY bears it, so a person other than the one who proposed it decides.",
      },
      remainder: {
        title: "Part of the amount is not accounted for",
        text: "Every child is recorded and this amount is left. When you see it back in WAMY's account on the bank statement, record it here and the transfer closes.",
      },
      wait_submit: { title: "Waiting to be submitted for approval", text: "" },
      wait_authorise: { title: "Waiting for approval", text: "" },
      wait_record: {
        title: "Authorised, waiting for the bank transfer",
        text: "The person who authorised it makes the bank transfer, then records it.",
      },
      wait_received: {
        title: "Waiting for the organization to record the arrival",
        text: "The organization sees the list on its page now. If it takes long, contact them.",
      },
      wait_handover: {
        title: "The organization is handing over to the families",
        text: "Each child appears here for confirmation as soon as the organization records the slip.",
      },
      wait_confirm: { title: "Slips waiting for someone to confirm them", text: "" },
      wait_absent: {
        title: "A family was not reached, and its money waits for a decision",
        text: "One of the confirmers accepts that the money stays with the organization, or one of the approvers records that it came back.",
      },
      wait_return: {
        title: "Returned money is waiting for confirmation",
        text: "Someone other than the person who recorded it confirms it.",
      },
      wait_shortfall: {
        title: "Money that will not come back is waiting for a decision",
        text: "A person other than the one who proposed it decides.",
      },
      wait_remainder: {
        title: "Part of the amount is not accounted for",
        text: "One of the approvers records its return when it reaches WAMY's account, or records that it will not come back.",
      },
      wait_accept: {
        title: "Waiting for someone to accept the amount that reached the organization",
        text: "",
      },
      settings_changed: {
        title: "The transfer settings changed",
        text: "This list was prepared with old settings. It is cancelled, then prepared again with the current ones.",
      },
      closed: {
        title: "This transfer is complete",
        text: "Everything the organization received is accounted for.",
      },
      cancelled: {
        title: "This list was cancelled",
        text: "No money left with it, and its payments are ready again for a new transfer.",
      },
    },
    arrived: {
      short:
        "Less reached the organization than was sent. The transfer does not close until this difference is accepted.",
      doubt: {
        far: "The amount arrived in another currency, at a rate far from the platform rate.",
        no_rate: "The amount arrived in a currency we hold no rate for.",
        writer:
          "The platform rate was written by someone who has a part in this transfer, so it cannot judge the amount alone.",
        jump: "The platform rate for this currency moved sharply from the rate before it, so it cannot judge the amount alone.",
      },
      waits:
        "Each child's share is counted from it, so no handover is confirmed until it is accepted.",
      sent: "Sent to the organization",
      got: "The organization recorded",
      missing: "The difference",
      rate: "The rate it arrived at",
      platform: "The platform rate",
      platformOn: (day: string) => `on ${day}`,
      noPlatform: "We hold no rate for this currency",
      would: "At the platform rate this would be",
      gap: "Difference from the platform rate",
      less: (here: string, sent: string, percent: number) =>
        `${here} less, which is ${sent} (${percent}%)`,
      over: (here: string, sent: string, percent: number) =>
        `${here} more, which is ${sent} (${percent}%)`,
      same: "No difference",
      rateBy: "The platform rate was written by",
      check:
        "Ask the organization for the bank advice and compare it with these figures. If they do not match, do not accept: ask the organization to correct what it recorded on its page.",
      whyYou:
        "You are asked because you took no part in this transfer: whoever sent the money does not accept its loss alone.",
      whyOther:
        "An admin who took no part in this transfer accepts it after seeing the bank advice: whoever sent the money does not accept its loss alone.",
      button: "It matches the advice, accept the amount",
      lead: "Each child's share is counted from the amount that arrived, and the slips are confirmed against it.",
      yes: "Accept the amount",
      reason: "What did you see on the bank advice?",
      done: "The amount that reached the organization is accepted.",
      by: "Accepted by",
    },
    shortfall: {
      button: "The rest will not come back",
      lead: (amount: string) =>
        `This records a shortfall of ${amount} that WAMY bears. Another person agrees to it, then the child's payment is ready to be sent again.`,
      yes: "Record the shortfall",
      reason: "Why will the rest not come back?",
      saved: "The shortfall is recorded and waits for another person to agree.",
    },
    why: {
      over: "A family received more than its share, so the other shares are counted from what is left.",
      lowered:
        "The organization lowered the amount it had recorded, so the shares are counted again.",
      late: "More money reached the organization after the transfer was complete, so the shares are counted again.",
    } as Record<Exclude<Waits, "short" | "rate">, string>,
    until: "The transfer does not close until the amount is accepted.",
    same: "This same amount was accepted before. It is asked again because of what was recorded after that.",
    before: "Recorded before it",
    over: (line: number, handed: string, share: string) =>
      `Line ${line}: ${handed} was handed over, and its share is ${share}.`,
    less: pluralOf({
      one: "One child's share is reduced by it.",
      other: "{0} children's shares are reduced by it.",
    }),
    empty: pluralOf({
      one: "Nothing is left for one child: once accepted, the approver proposes the shortfall and another person agrees to it.",
      other:
        "Nothing is left for {0} children: once accepted, the approver proposes each shortfall and another person agrees to it.",
    }),
    none: "Nothing of this child's share arrived, so the family is not waited for.",
    noneButton: "Record that the share did not arrive",
    noneLead:
      "WAMY bears this share. Another person agrees to it, then the child's payment is ready to be sent again.",
    noneWhy: "Why did the share not arrive?",
    noneOf: (line: number) => `Nothing of line ${line}'s share arrived`,
    more: (amount: string) => `${amount} is left for the family and not handed over yet.`,
    part: (day: string, amount: string) => `Before it: ${amount} handed over on ${day}.`,
    partSlip: "Open its slip",
  },
});
