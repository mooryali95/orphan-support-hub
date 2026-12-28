import { defineCopy, pluralOf } from "@/lib/locale";
import type { HandoverProblem, OrgRowState, Waits } from "@/lib/transfers";

/** نصوص الجهة الميدانية: موظّفٌ على هاتفه، يسجّل ما وصل ثم أسرةً أسرة. ما يُرفض في `codes.ts`. */
/** الصفّ تسليمٌ لا طفل: لطفلٍ واحد شهران في تحويلٍ واحد أحياناً. */
const handovers = pluralOf(
  {
    zero: "لا تسليم",
    one: "تسليمٌ واحد",
    two: "تسليمان",
    few: "{0} تسليمات",
    many: "{0} تسليماً",
    other: "{0} تسليم",
  },
  0,
  "ar",
);

export const ORG_TRANSFERS_COPY = defineCopy("components/org/transfers/copy", {
  ar: {
    loadFailed: "تعذّرت قراءة التحويلات. ما تراه غائب لا صفر.",
    retry: "أعد المحاولة",
    wait: "لحظة…",
    batch: (month: string) => `تحويل ${month}`,
    sent: (amount: string, day: string) => `أُرسل ${amount} في ${day}`,
    closed: "اكتمل",
    closedTitle: (n: number | string) => `تحويلاتٌ سابقة (${n})`,
    wentBack: "عاد كلّه إلى الندوة، ولا شيء عليكم فيه.",
    partBack: (sum: string) => `عاد منه ${sum} إلى الندوة.`,

    step1: "ما وصل إلى حسابكم",
    step1Lead: "اكتبوا ما أضافه البنك إلى حسابكم فعلاً، ولو نقص بسبب رسوم البنك.",
    day: "يوم الوصول",
    amount: "المبلغ الذي وصل",
    currency: "عملة حسابكم",
    save1: "احفظ ما وصل",
    saved1: "حُفظ. سجّلوا الآن التسليم أسرةً أسرة.",
    savedWaits: "حُفظ، والإدارة تراجعه.",
    arrived: (amount: string, day: string) => `وصل ${amount} في ${day}`,
    edit: "صحّح",
    bounced: (back: string, expected: string) =>
      `أعاد البنك ${back} قبل أن يصلكم، فأكثر ما ينتظركم ${expected}.`,
    less: (missing: string) => `نقص ${missing} في الطريق إليكم، والإدارة تراجعه.`,
    waits: {
      rate: "وصلكم المبلغ بعملتكم، والإدارة تراجع سعره.",
      over: "أخذت أسرةٌ أكثر من نصيبها، والإدارة تراجع أنصبة الباقين.",
      lowered: "أنقصتم ما كُتب أنه وصل، والإدارة تراجعه.",
      late: "وصل مالٌ بعد أن اكتمل التحويل، والإدارة تراجعه.",
    } as Record<Exclude<Waits, "short">, string>,
    waitsDo:
      "لا تبدؤوا تسليماً جديداً حتى تقبله، فيظهر هنا نصيب كلّ أسرة. وما سلّمتموه من قبل فسجّلوه الآن كما وقع: بمبلغه ويومه وإيصاله.",
    restCame: "وصل الباقي؟ صحّحوا المبلغ",
    cancel: "تراجع",

    step2: "التسليم للأسر",
    first: "سجّلوا أوّلاً ما وصل إلى حسابكم، ثم يُفتح التسجيل لكلّ طفل.",
    progress: (n: number | string, of: number | string) => `سُجّل ${n} من ${of}`,
    left: (n: number) => `بقي ${handovers(n)}`,
    allDone: "سُجّل كلّ تسليمٍ في هذا التحويل. تراجع الإدارة الإيصالات وتؤكّد الوصول.",
    next: (child: string) => `التالي: ${child}`,
    print: "اطبع إيصالاتٍ للتوقيع",
    printNote: "ورقةٌ لكلّ طفل برقم سطره، بلا اسمه.",
    line: (n: number | string) => `السطر ${n}`,
    due: (amount: string) => `المستحقّ ${amount}`,

    state: {
      todo: "لم يُسجَّل بعد",
      refused: "أُعيد الإيصال إليكم، سجّلوه من جديد",
      short: "سُجّل أقلّ من المستحقّ",
      more: "بقي للأسرة مبلغٌ لم يُسلَّم",
      rest: "سُلّم بعضه، وتعذّر الباقي",
      empty: "لم يصل لهذه الأسرة شيء، والإدارة تحسمه",
      sent: "سُجّل",
      problem: "تعذّر التسليم",
      confirmed: "أُكّد الوصول",
      waiting: "محفوظٌ حتى تصلوا إلى الأسرة",
      returned: "عاد المال إلى الندوة",
      return_pending: "عاد المال، وتراجعه الإدارة",
    } as Record<OrgRowState, string>,
    handed: (amount: string, day: string) => `سُلّم ${amount} في ${day}`,
    handedAt: (amount: string, day: string) => `${amount} في ${day}`,
    rest: (rest: string) => `بقي للأسرة ${rest}. سلّموه، ثم سجّلوه وحده بيومه وإيصاله.`,
    addAgain: "سجّلوا تسليماً آخر للأسرة نفسها",
    fix: "صحّحوا ما سُجّل",

    photo: "صورة الإيصال الموقّع",
    shoot: "صوّر الإيصال",
    pick: "اختر من الهاتف",
    again: "صوّر من جديد",
    preparing: "تُجهَّز الصورة…",
    photoReady: "الصورة جاهزة",
    pdfReady: "الملفّ جاهز",
    photoMissing: "تنقصه صورة الإيصال الموقّع. صوّروها أو اختاروها.",
    photoAlt: "صورة الإيصال قبل حفظها",
    handedOn: "يوم التسليم",
    handedAmount: (cur: string) => `المبلغ الذي استلمته الأسرة (${cur})`,
    save: "سجّل التسليم",
    saving: "تُرفع الصورة وتُحفظ…",
    saved: (child: string) => `سُجّل تسليم ${child}.`,
    savedShort: (child: string) => `سُجّل ${child}، والمبلغ أقلّ من المستحقّ.`,

    cannot: "تعذّر التسليم",
    cannotRest: "تعذّر تسليم الباقي",
    cannotTitle: "لماذا تعذّر؟",
    problems: {
      family_unreachable: "لم نصل إلى الأسرة",
      child_left: "لم يعد الطفل عندنا",
      other: "سببٌ آخر",
    } as Record<HandoverProblem, string>,
    problemLead: {
      family_unreachable: "يبقى المبلغ محفوظاً عندكم حتى تصلوا إليها، ثم تسجّلون التسليم.",
      child_left: "تتواصل معكم الإدارة لإعادة المبلغ، ويُبلَّغ مسؤول الحماية.",
      other: "تتواصل معكم الإدارة. لا تكتبوا هنا تفاصيل عن الأسرة.",
    } as Record<HandoverProblem, string>,
    safeguarding: "لأيّ خوفٍ على طفلٍ استعملوا صفحة الحماية",
    saveProblem: "سجّل أنه تعذّر",
    savedProblem: (child: string) => `سُجّل أنّ تسليم ${child} تعذّر.`,
    savedRest: (child: string) => `سُجّل أنّ باقي نصيب ${child} تعذّر، وما سُلّم باقٍ كما كُتب.`,

    leftover: (amount: string) =>
      `بقي عندكم ${amount} من هذا التحويل. تواصلوا مع الإدارة لإعادته إلى حساب الندوة.`,
    kept: pluralOf(
      {
        one: "اكتمل هذا التحويل، وبقي عندكم مبلغ تسليمٍ واحد حتى تصلوا إلى أسرته.",
        two: "اكتمل هذا التحويل، وبقي عندكم مبلغ تسليمين حتى تصلوا إلى أصحابهما.",
        few: "اكتمل هذا التحويل، وبقي عندكم مبلغ {0} تسليمات حتى تصلوا إلى أسرها.",
        many: "اكتمل هذا التحويل، وبقي عندكم مبلغ {0} تسليماً حتى تصلوا إلى أسرها.",
        other: "اكتمل هذا التحويل، وبقي عندكم مبلغ {0} تسليم حتى تصلوا إلى أسرها.",
      },
      0,
      "ar",
    ),
    keptDo: "حين تصلون إليها سجّلوا التسليم بإيصاله كالمعتاد. وإن لم تصلوا فأخبروا الإدارة.",
    notIn: "ليسوا في هذا التحويل",
    notInLead: "أطفالٌ مكفولون عندكم لم تدخل لهم دفعةٌ في هذا التحويل. لا شيء عليكم.",

    slip: {
      title: "إيصال تسليم كفالة",
      batch: "رقم التحويل",
      line: "رقم السطر",
      month: "الشهر",
      got: (amount: string) => `استلمتُ ${amount} كاملاً`,
      gotBlank: "استلمتُ هذا المبلغ كاملاً",
      who: "اسم المستلم وصلته بالطفل",
      amount: "المبلغ والعملة",
      day: "يوم الاستلام",
      sign: "توقيع المستلم أو بصمته",
      note: "وقّع بعد أن تعدّ المبلغ. هذا الإيصال لطفلٍ واحد.",
    },
  },
  en: {
    loadFailed: "The transfers could not be read. The figures are missing, not zero.",
    retry: "Try again",
    wait: "One moment…",
    batch: (month: string) => `${month} transfer`,
    sent: (amount: string, day: string) => `${amount} sent on ${day}`,
    closed: "Complete",
    closedTitle: (n: number | string) => `Past transfers (${n})`,
    wentBack: "All of it went back to WAMY. There is nothing for you to do.",
    partBack: (sum: string) => `${sum} of it went back to WAMY.`,

    step1: "What reached your account",
    step1Lead:
      "Enter what the bank actually added to your account, even if bank charges reduced it.",
    day: "Arrival day",
    amount: "Amount that arrived",
    currency: "Currency of your account",
    save1: "Save what arrived",
    saved1: "Saved. Now record the handover family by family.",
    savedWaits: "Saved. The administration is reviewing it.",
    arrived: (amount: string, day: string) => `${amount} arrived on ${day}`,
    edit: "Correct it",
    bounced: (back: string, expected: string) =>
      `The bank returned ${back} before it reached you, so ${expected} is the most that can arrive.`,
    less: (missing: string) =>
      `${missing} was lost on the way to you, and the administration is looking into it.`,
    waits: {
      rate: "The money arrived in your currency, and the administration is checking its rate.",
      over: "A family received more than its share, and the administration is reviewing the other shares.",
      lowered:
        "You lowered the amount recorded as arrived, and the administration is reviewing it.",
      late: "Money arrived after the transfer was complete, and the administration is reviewing it.",
    } as Record<Exclude<Waits, "short">, string>,
    waitsDo:
      "Start no new handover until it is accepted. Each family's share then shows here. What you already handed over, record it now as it happened: its amount, its day and its slip.",
    restCame: "Did the rest arrive? Correct the amount",
    cancel: "Go back",

    step2: "Handover to the families",
    first: "Record what reached your account first. Then each child opens for recording.",
    progress: (n: number | string, of: number | string) => `${n} of ${of} recorded`,
    left: pluralOf({ one: "{0} handover left", other: "{0} handovers left" }),
    allDone:
      "Every handover in this transfer is recorded. The administration reviews the slips and confirms receipt.",
    next: (child: string) => `Next: ${child}`,
    print: "Print slips to sign",
    printNote: "One page per child with the line number, without a name.",
    line: (n: number | string) => `Line ${n}`,
    due: (amount: string) => `${amount} due`,

    state: {
      todo: "Not recorded yet",
      refused: "The slip came back to you. Record it again",
      short: "Recorded below the amount due",
      more: "The family has an amount left to receive",
      rest: "Part handed over, the rest was not possible",
      empty: "Nothing arrived for this family, and the administration settles it",
      sent: "Recorded",
      problem: "Not handed over",
      confirmed: "Receipt confirmed",
      waiting: "Kept until you reach the family",
      returned: "Money returned to WAMY",
      return_pending: "Money returned, under review",
    } as Record<OrgRowState, string>,
    handed: (amount: string, day: string) => `${amount} handed over on ${day}`,
    handedAt: (amount: string, day: string) => `${amount} on ${day}`,
    rest: (rest: string) =>
      `${rest} is left for the family. Hand it over, then record it on its own with its day and slip.`,
    addAgain: "Record another handover to the same family",
    fix: "Correct what is recorded",

    photo: "Photo of the signed slip",
    shoot: "Take a photo of the slip",
    pick: "Choose from the phone",
    again: "Take it again",
    preparing: "Getting the photo ready…",
    photoReady: "The photo is ready",
    pdfReady: "The file is ready",
    photoMissing: "The photo of the signed slip is missing. Take it or choose it.",
    photoAlt: "The slip photo before saving",
    handedOn: "Handover day",
    handedAmount: (cur: string) => `Amount the family received (${cur})`,
    save: "Record the handover",
    saving: "Uploading and saving the photo…",
    saved: (child: string) => `Handover to ${child} is recorded.`,
    savedShort: (child: string) => `${child} is recorded, with less than the amount due.`,

    cannot: "Could not hand it over",
    cannotRest: "Could not hand over the rest",
    cannotTitle: "Why not?",
    problems: {
      family_unreachable: "We could not reach the family",
      child_left: "The child is no longer with us",
      other: "Another reason",
    } as Record<HandoverProblem, string>,
    problemLead: {
      family_unreachable:
        "The amount stays with you until you reach them. Then you record the handover.",
      child_left:
        "The administration contacts you to return the amount, and the safeguarding officer is told.",
      other: "The administration contacts you. Do not write family details here.",
    } as Record<HandoverProblem, string>,
    safeguarding: "For any concern about a child, use the safeguarding page",
    saveProblem: "Record that it was not possible",
    savedProblem: (child: string) => `Recorded: the handover to ${child} was not possible.`,
    savedRest: (child: string) =>
      `Recorded: the rest for ${child} could not be handed over. What was handed over stays as recorded.`,

    leftover: (amount: string) =>
      `${amount} of this transfer is left with you. Contact the administration to return it to WAMY's account.`,
    kept: pluralOf({
      one: "This transfer is complete, and the amount of {0} handover stays with you until you reach the family.",
      other:
        "This transfer is complete, and the amounts of {0} handovers stay with you until you reach the families.",
    }),
    keptDo:
      "When you reach them, record the handover with its slip as usual. If you cannot, tell the administration.",
    notIn: "Not in this transfer",
    notInLead:
      "Sponsored children with you who have no payment in this transfer. Nothing for you to do.",

    slip: {
      title: "Sponsorship handover slip",
      batch: "Transfer number",
      line: "Line number",
      month: "Month",
      got: (amount: string) => `I received ${amount} in full`,
      gotBlank: "I received this amount in full",
      who: "Recipient's name and relation to the child",
      amount: "Amount and currency",
      day: "Day received",
      sign: "Recipient's signature or fingerprint",
      note: "Sign after counting the amount. This slip is for one child.",
    },
  },
});
