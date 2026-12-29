import { defineCopy, pluralOf } from "@/lib/locale";
import type { BatchStatus, StepName } from "@/lib/transfers";

/**
 * نصوص شاشات التحويل في الإدارة و«بيانات الدولة». ما ترفضه القاعدة في `codes.ts` وحده.
 * كلّ سطرٍ لمن ليس محاسباً ولا مبرمجاً: ما حدث، وما الخطوة، ومن يعملها.
 */
const children = pluralOf(
  {
    zero: "لا أطفال",
    one: "طفلٌ واحد",
    two: "طفلان",
    few: "{0} أطفال",
    many: "{0} طفلاً",
    other: "{0} طفل",
  },
  0,
  "ar",
);
/** السطر شهرُ كفالةٍ لطفل، وللطفل الواحد شهران أحياناً: يُعدّ الأشهر، والأطفال حين يختلفون. */
const months = pluralOf(
  {
    zero: "لا أشهر",
    one: "شهر كفالةٍ واحد",
    two: "شهرا كفالة",
    few: "{0} أشهر كفالة",
    many: "{0} شهر كفالة",
    other: "{0} شهر كفالة",
  },
  0,
  "ar",
);
/** والتسليم صفٌّ يُؤكَّد بإيصاله أو بما تعذّر فيه. */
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
const payments = pluralOf(
  {
    zero: "لا دفعات",
    one: "دفعةٌ واحدة",
    two: "دفعتان",
    few: "{0} دفعات",
    many: "{0} دفعةً",
    other: "{0} دفعة",
  },
  0,
  "ar",
);

const waitingFamily = pluralOf(
  {
    one: "مبلغ تسليمٍ واحد محفوظٌ عند الجهة حتى تصل إلى أسرته",
    two: "مبلغ تسليمين محفوظٌ عند الجهة حتى تصل إلى أصحابهما",
    few: "مبلغ {0} تسليمات محفوظٌ عند الجهة حتى تصل إلى أسرها",
    many: "مبلغ {0} تسليماً محفوظٌ عند الجهة حتى تصل إلى أسرها",
    other: "مبلغ {0} تسليم محفوظٌ عند الجهة حتى تصل إلى أسرها",
  },
  0,
  "ar",
);

export const TRANSFERS_COPY = defineCopy("components/admin/transfers/copy", {
  ar: {
    lead: "كلّ كفالةٍ دُفعت تُرسل إلى جهة طفلها: شخصٌ يجهّز القائمة، وثانٍ يعتمدها ويحوّل من البنك، ثم تسلّم الجهة كلّ أسرة بإيصال، وثالثٌ يؤكّد الوصول.",
    country: "الدولة",
    loadFailed: "تعذّرت قراءة التحويلات. ما تراه غائب لا صفر.",
    retry: "أعد المحاولة",
    notReady: "شاشات التحويل تحتاج تحديث القاعدة أولاً (الخطوة 1 في دليل الإطلاق).",
    noCountry: "لا دولة لك فيها دورٌ في التحويل. يضيفك مشرف الدولة إلى فريقها.",
    back: "كلّ التحويلات",
    cancelForm: "تراجع",
    wait: "لحظة…",
    showAll: (n: number | string) => `اعرض الكلّ (${n})`,

    // ما ينتظر القارئ
    turnsTitle: "ينتظرك الآن",
    turnsNone: "لا خطوة تنتظرك الآن.",
    turn: {
      submit: "راجع القائمة وأرسلها للاعتماد",
      authorise: "راجع القائمة واعتمدها",
      record: "حوّل من البنك ثم سجّل التحويل",
      confirm: "افتح الإيصالات وأكّد الوصول",
      recheck: "قيل إن المال لم يخرج: انظر في كشف البنك وقرّر",
      accept: "راجع المبلغ الذي وصل الجهة، ثم اقبله",
      gap: "عاد من المال أقلّ ممّا يجب: احسب الباقي",
      moved: "أشهرٌ لأطفالٍ انتقلوا إلى هذه الجهة: قل أسُوّيت عند جهتها الأولى أم تُرسل",
      moved_nobody:
        "أشهرٌ لأطفالٍ انتقلوا إلى هذه الجهة، ولا أحد يستطيع أن يجيب عنها: كلّ مديرٍ يملك إحدى الجهتين. يلزم مديرٌ جديد لا يملك أيّاً منهما.",
    },

    // ما يلزم أولاً
    setupTitle: "ما يلزم قبل أوّل تحويل",
    setup: {
      officer: {
        title: "مسؤول الحماية",
        text: "لا يُرسل مالٌ إلى جهة قبل أن يكون مسؤول الحماية مفعّلاً في المنصّة. يسمّيه مشرفٌ غيره من «التواصل».",
      },
      settings: {
        title: "إعداد التحويل لهذه الدولة",
        text: "أيّ جهةٍ تستلم، ومن يجهّز ومن يعتمد ومن يؤكّد. يقترحه مشرفٌ ويفعّله آخر.",
      },
      statement: {
        title: "كشف مزوّد الدفع",
        text: "ملفٌّ من مزوّد الدفع يثبت أن المال وصل إلى حساب الندوة فعلاً. لا تدخل دفعةٌ تحويلاً بلا هذا الإثبات.",
      },
      prepare: {
        title: "تجهيز القائمة",
        text: "بضغطةٍ واحدة تجتمع الدفعات الجاهزة في قائمة، ويظهر ما بقي خارجها ولماذا.",
      },
    },
    setupWaiting: "اقتُرح الإعداد وينتظر أن يفعّله مشرفٌ آخر.",
    setupTeam: "تكمله الإدارة. لا شيء عليك الآن.",
    setupDone: "تمّ",
    setupNow: "الخطوة الآن",
    openSettings: "افتح إعداد التحويل",
    openImport: "افتح كشف مزوّد الدفع",

    // الجهات والقوائم
    orgsTitle: "الجهات",
    coverage: {
      ready: "جاهزة للتحويل",
      open: "في تحويلٍ لم يُسجَّل بعد",
      out: "ليست جاهزة",
      sent: "حُوِّلت",
      before: "دُفعت قبل شهر البداية",
      part: "بدأ صرفها من سجلّ الدعم",
    },
    inLedger: "مكان هذين سجلّ الدعم، لا هذا التحويل:",
    whyOut: "لماذا ليست جاهزة؟",
    noPayments: "لا دفعات لهذه الجهة منذ شهر البداية.",
    upTo: "ما دُفع حتى نهاية",
    prepare: "جهّز التحويل",
    prepareNote: (n: number) => `${payments(n)} في قائمةٍ واحدة تراجعها قبل أن ترسلها.`,
    inCurrency: (cur: string) => `بعملة ${cur}`,
    prepareOther: "يجهّزها أحد المسمّين في إعداد التحويل.",
    nothingReady: "لا دفعة جاهزة الآن. ارفع كشف مزوّد الدفع الأحدث لتظهر هنا.",
    nothingReadyTeam: "لا دفعة جاهزة الآن.",
    openBatch: (no: string) => `افتح التحويل ${no}`,
    prepared: (no: string) => `جُهّز التحويل ${no}. راجعه ثم أرسله للاعتماد.`,
    noSetting: (n: number) =>
      `لأطفالٍ لا إعداد تحويلٍ لجهتهم: ${payments(n)}. لا يُرسل منها شيء قبل إعدادها.`,
    batchesTitle: "التحويلات",
    noBatches: "لا تحويل في هذه الدولة حتى الآن.",
    batchOf: (month: string, org: string) => `${month}، ${org}`,
    lines: months,
    kids: children,
    linesAndKids: (lines: string, kids: string) => `${lines}، ${kids}`,
    handovers,
    payments,
    confirmedOf: (n: number, of: number) => `أُكّد وصول ${n} من ${of}`,
    rowBack: (sum: string) => `عاد منها ${sum}`,
    rowLost: (sum: string) => `ولن يعود ${sum}`,
    rowShort: "وصل المبلغ ناقصاً",
    waitingFamily,
    dayCount: pluralOf(
      {
        zero: "حُوّل اليوم",
        one: "منذ يوم",
        two: "منذ يومين",
        few: "منذ {0} أيّام",
        many: "منذ {0} يوماً",
        other: "منذ {0} يوم",
      },
      0,
      "ar",
    ),
    status: {
      draft: "مسوّدة",
      submitted: "تنتظر الاعتماد",
      authorised: "اعتُمدت، تنتظر البنك",
      recorded: "حُوّلت",
      cancelled: "أُلغيت",
    } as Record<BatchStatus, string>,
    closed: "اكتملت",

    // التحويل نفسه
    batchTitle: (month: string, org: string) => `تحويل ${month} إلى ${org}`,
    stepsTitle: "أين وصل التحويل",
    stepOf: (n: number, of: number) => `الخطوة ${n} من ${of}`,
    stepsAll: "من عمل كلّ خطوة",
    step: {
      prepared: "تجهيز القائمة",
      submitted: "الإرسال للاعتماد",
      authorised: "الاعتماد",
      recorded: "التحويل من البنك",
      received: "وصوله إلى الجهة",
      handed: "التسليم للأسر",
      confirmed: "تأكيد الوصول",
    } as Record<StepName, string>,
    by: {
      you: "أنت",
      staff: "أحد المسمّين",
      org: "الجهة",
    },
    ofRows: (n: number, of: number) => `${n} من ${of}`,
    ofBack: (n: number) => `وعاد ${n}`,
    ofKept: (n: number) => `وينتظر الأسرة ${n}`,
    stepState: { done: "تمّت", now: "الآن", todo: "لاحقاً" },

    // الخطوة التالية
    nextTitle: "الخطوة التالية",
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
        title: "عاد نصيب طفلٍ ناقصاً",
        text: "لا تُرسل دفعة الطفل من جديد حتى يُحسب نصيبه كلّه. إن عاد الباقي إلى حساب الندوة فسجّله، وإن كان لن يعود (رسم بنكٍ مثلاً) فسجّله نقصاً تتحمّله الندوة.",
      },
      confirm: {
        title: "افتح كلّ إيصال، ثم أكّد وصوله",
        text: "اقرأ في الصورة المبلغ والتاريخ والتوقيع. لا يُؤكَّد طفلٌ قبل فتح إيصاله، ولا زرّ يؤكّد الكلّ.",
      },
      decide_return: {
        title: "مالٌ عاد من الجهة، يلزم تأكيدك",
        text: "انظر في كشف البنك: هل وصل المبلغ بهذا الرقم؟ أكّده إن وصل، وارفضه إن لم يصل.",
      },
      decide_shortfall: {
        title: "نقصٌ لن يعود، يلزمه قرارك",
        text: "عاد نصيب طفلٍ ناقصاً، وقال غيرك إن الباقي لن يعود. موافقتك تعني أن الندوة تتحمّله، ولذلك يقرّره شخصٌ غير من اقترحه.",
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
    waitFor: { prepare: "من يجهّز", approve: "من يعتمد", confirm: "من يؤكّد" },
    closedRest: "لا شيء بعده.",
    closedKept: "حين تسجّل الجهة تسليمه يُفتح التحويل ليُؤكَّد إيصاله.",
    waitTeam: "يعملها أحد المسمّين في إعداد التحويل.",
    waitCount: (n: number) => `${handovers(n)} بانتظار التأكيد.`,
    leftCount: (n: number) => `بقي ${handovers(n)}.`,
    changedCount: (n: number) => `ما تغيّر: ${payments(n)}.`,

    // المبلغ الواصل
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
      lead: "تتحمّل الندوة هذا الفرق، ولا يُنقص من نصيب طفل.",
      leadRate: "يُحسب نصيب كلّ طفلٍ من المبلغ الذي وصل، ثم تُؤكَّد الإيصالات عليه.",
      yes: "اقبل المبلغ",
      reason: "ماذا رأيت في إشعار البنك؟",
      done: "قُبل المبلغ الذي وصل الجهة.",
      by: "قبِله",
    },
    // قيل إن المال لم يخرج
    notSentBy: (who: string, day: string) => `سجّل ${who} في ${day} أن المال لم يخرج`,
    recheckYes: "نعم، خرج المال",
    recheckNo: "لم يخرج، أعتمدها من جديد",
    recheckChanged: "إن لم يخرج فأعد القائمة إلى من جهّزها: تغيّر بعض دفعاتها، فلا تُعتمد كما هي.",
    recordForWhy: "لماذا تسجّله أنت؟",
    recordForHint: (who: string) =>
      `يُطلب السبب لأن من اعتمدها غيرك (${who}). اكتب ماذا رأيت في كشف البنك.`,
    recordForNot: "وإن لم يخرج المال من البنك:",
    // نقص نصيب طفل
    cameShort: (back: string, of: string, missing: string) =>
      `عاد ${back} من ${of}، وينقصه ${missing}.`,
    cameUnknown: (back: string) =>
      `عاد ${back}. ويُعرف كم كان نصيبه وكم ينقصه بعد قبول المبلغ الذي وصل الجهة.`,
    shortfall: {
      button: "الباقي لن يعود",
      lead: (amount: string) =>
        `يُسجَّل نقصٌ قدره ${amount} تتحمّله الندوة. يوافق عليه شخصٌ آخر، ثم تصير دفعة الطفل جاهزةً لتُرسل من جديد.`,
      part: (amount: string) =>
        `والباقي (${amount}) نقص قبل أن يصل الجهة، ويحسمه قبول المبلغ الذي وصلها، لا هذه الخطوة.`,
      yes: "سجّل النقص",
      reason: "لماذا لن يعود الباقي؟",
      saved: "سُجّل النقص، وينتظر موافقة شخصٍ آخر.",
    },
    restBack: "عاد الباقي إلى الحساب",

    // الاعتماد: السؤال الأخير
    askTitle: (total: string, org: string) => `تعتمد إرسال ${total} إلى ${org}؟`,
    askLocks: "من الآن تُقفل القائمة: لا تعديل ولا إلغاء.",
    askThen: "ثم حوّل هذا المبلغ نفسه من البنك، بتحويلٍ واحد.",
    askLast: "ثم سجّل رقم التحويل هنا، فتظهر القائمة للجهة.",
    askYes: "نعم، اعتمد وأقفل القائمة",
    askNo: "ليس الآن",

    // التسجيل
    bankRef: "رقم التحويل في إشعار البنك",
    bankAmount: (cur: string) => `المبلغ في إشعار البنك (${cur})`,
    bankDay: "يوم التحويل",
    recordTotal: (total: string) => `مجموع القائمة ${total}. يجب أن يطابقه إشعار البنك بالضبط.`,
    account_ref: "حساب الجهة",

    // الأرقام
    sumsTitle: "كيف يجتمع المجموع",
    sum: {
      paid: "ما دفعه الكافلون",
      held: (n: number) => `بقي خارج القائمة (${payments(n)})`,
      heldNoMoney: (n: number) => `لا يشمل هذا المجموع ما بقي خارج القائمة (${payments(n)}).`,
      refunded: "رُدّ إلى أصحابه",
      fee: "رسوم مزوّد الدفع",
      feeBorne: (fee: string) => `رسوم مزوّد الدفع ${fee} تتحمّلها الندوة، فلا تُخصم من الأطفال.`,
      total: "يُحوَّل إلى الجهة",
    },
    sumsBroken: "الأرقام على هذه الشاشة لا تجتمع. لا تعتمد ولا تحوّل، وأبلغ الإدارة برقم التحويل.",
    after: {
      title: "حساب المبلغ عند الجهة",
      sent: "حُوّل إليها",
      received: "وصل حسابها",
      left: "لم يُسلَّم بعد",
      waiting: "محفوظٌ لأسرٍ لم يُوصل إليها",
      none: "لم تسجّل الوصول بعد",
      bounced: "أعاده البنك قبل أن يصلها",
      gap: "أعاده البنك ولم يُحسب في حساب الندوة",
      remainder: "باقٍ من تقريب الأنصبة إلى ما يُسلَّم نقداً",
    },
    corrections: "رُدّ بعد التحويل، وتتحمّله الندوة",
    correction: (line: number, amount: string) => `السطر ${line}: ${amount}`,

    // الأسطر
    linesTitle: (count: string) => `القائمة (${count})`,
    line: (n: number | string) => `السطر ${n}`,
    how: "التفاصيل",
    paid: "دُفع",
    refunded: "رُدّ",
    fee: "الرسم",
    sent: "يُحوَّل",
    resent: "أُرسلت من قبل وعادت، وهذه إعادة إرسالها.",
    excludedTitle: (n: number) => `بقي خارج القائمة (${payments(n)})`,
    excludedTeam: "تعرف الإدارة سبب كلٍّ منها.",
    toConfirm: (n: number) => `تنتظر تأكيدك (${handovers(n)})`,
    others: (count: string) => `بقيّة القائمة (${count})`,
    bankTitle: "ما تكتبه في البنك",
    printList: "اطبع قائمة البنك",
    printNote: "فيها رمز ملفّ كلّ طفلٍ ومبلغه، بلا اسم.",
    printAgain: "اطبع القائمة",
    logTitle: "سجلّ هذا التحويل",
    exportTitle: "تصدير التحويلات",

    // صفوف التسليم
    rowState: {
      todo: "تنتظر تسجيل الجهة",
      handed: "سُلّم، ينتظر التأكيد",
      problem: "تعذّر التسليم",
      delivered: "أُكّد الوصول",
      waiting_family: "محفوظٌ حتى يُوصل إلى الأسرة",
      returned: "عاد المال",
      return_pending: "مالٌ عائد ينتظر التأكيد",
    },
    problem: {
      family_unreachable: "لم تصل الجهة إلى الأسرة",
      child_left: "لم يعد الطفل عند الجهة",
      other: "سببٌ آخر، اسأل الجهة عنه",
    },
    handedOn: (day: string, amount: string) => `سُلّم ${amount} في ${day}`,
    sentPart: (amount: string) => `أُرسل ${amount}`,
    dueIs: (due: string) => `المستحقّ ${due}`,
    shortBy: "سُلّم أقلّ من المستحقّ. اطلب من الجهة إكماله.",
    openSlip: "افتح الإيصال",
    closeSlip: "أغلق الإيصال",
    slipOf: (child: string) => `إيصال ${child}`,
    slipPdf: "افتح ملفّ الإيصال في نافذةٍ جديدة",
    slipFull: "كبّر الصورة في نافذةٍ جديدة",
    slipFailed: "تعذّر عرض الصورة. افتحها في نافذةٍ جديدة أو أعد المحاولة.",
    slipAgain: "افتح الإيصال من جديد",
    refuseSlip: "الإيصال لا يطابق",
    refuseSlipLead: "يعود الصفّ إلى الجهة ومعه ما تكتبه، لتسجّله من جديد بصورةٍ صحيحة.",
    refuseSlipWhy: "ما الذي لا يطابق؟",
    refuseSlipDone: (child: string) => `أُعيد إيصال ${child} إلى الجهة لتصحّحه.`,
    slipRefused: (why: string) => `أُعيد إيصاله إلى الجهة: ${why}`,
    confirmedBy: "أكّده",
    confirm: "أكّد الوصول",
    confirmFirst: "افتح الإيصال أولاً",
    confirmLater: "يُؤكَّد هذا الإيصال بعد أن يُقبل المبلغ الذي وصل الجهة.",
    confirmed: (child: string) => `أُكّد وصول نصيب ${child}.`,
    allClosed: "اكتمل التحويل كلّه.",
    acceptWait: "اقبل الانتظار",
    acceptWaitLead: "يبقى نصيب الطفل محفوظاً عند الجهة حتى تصل إلى أسرته. لا يُقال لكافله إنه وصل.",
    waited: (child: string) => `حُفظ نصيب ${child} حتى تصل الجهة إلى أسرته.`,
    recordReturn: "سجّل أن المال عاد",
    recordReturnLead:
      "بعد أن تراه في كشف البنك، وبالمبلغ الذي وصل فعلاً. يؤكّده شخصٌ آخر. وإن عاد النصيب كاملاً صارت الدفعة جاهزةً لتُرسل من جديد.",
    recordRestLead: (amount: string) =>
      `سجّله بعد أن ترى ${amount} في كشف البنك عائداً إلى حساب الندوة. يؤكّده شخصٌ آخر.`,
    returnSaved: "سُجّل المال العائد، وينتظر أن يؤكّده شخصٌ آخر.",
    returnDay: "يوم وصوله إلى حساب الندوة",
    returnRef: "رقم التحويل في كشف البنك",
    returnAmount: (cur: string) => `المبلغ (${cur})`,
    returnsTitle: "مالٌ عاد من الجهة",
    returnsShort: "مالٌ عاد من الجهة، ونقصٌ لن يعود",
    returnLine: (n: number) => `نصيب السطر ${n}`,
    returnGap: (n: number) => `لن تعود من نصيب السطر ${n}`,
    returnRest: "باقي المبلغ",
    returnState: { proposed: "ينتظر التأكيد", confirmed: "تأكّد وصوله", refused: "رُفض" },
    shortState: { proposed: "ينتظر القرار", confirmed: "تتحمّله الندوة", refused: "رُفض" },
    returnMine: "سجّلته أنت، ويقرّره غيرك.",
    returnLater: "يُؤكَّد بعد أن يُقبل المبلغ الذي وصل الجهة، فمنه يُحسب نصيب الطفل.",
    returnWhy: "ماذا رأيت في كشف البنك؟",
    returnYes: "وصل، أكّده",
    returnNo: "لم يصل، ارفضه",
    returnDecided: {
      confirmed: "تأكّد وصول المال العائد.",
      partly: "تأكّد وصول هذا المبلغ. وما زال ينقص نصيبَ الطفل شيءٌ يسجّله أحد المعتمِدين.",
      refused: "رُفض. لم يصل المال.",
    },
    shortWhy: "لماذا هذا قرارك؟",
    shortYes: "أوافق، تتحمّله الندوة",
    shortNo: "لا أوافق، يُطلب الباقي",
    shortDecided: {
      confirmed: "ووفق على النقص، وتتحمّله الندوة.",
      refused: "رُفض النقص. يُطلب باقي المال من الجهة أو من البنك.",
    },

    // خطواتٌ بسبب
    reason: "السبب",
    reasonHint: "جملةٌ يفهمها من يراجع بعدك. لا تكتب اسم طفلٍ ولا تفاصيل أسرته.",
    more: "خيارات أخرى",
    backStep: {
      return: {
        button: "أعدها إلى من جهّزها",
        lead: "تعود مسوّدةً يحدّثها من جهّزها ثم يرسلها من جديد.",
        yes: "أعد القائمة",
        done: "أُعيدت القائمة إلى من جهّزها.",
      },
      cancel: {
        button: "ألغِ هذا التحويل",
        lead: "لم يخرج مالٌ بعد. تعود الدفعات كلّها جاهزةً لتحويلٍ جديد.",
        yes: "ألغِ التحويل",
        done: "أُلغي التحويل.",
      },
      not_sent: {
        button: "لم يُحوَّل من البنك",
        lead: "إن لم يستطع من اعتمد أن يحوّل، فتأكّد معه ومن كشف البنك أن المال لم يخرج، ثم اكتب ذلك هنا. تعود القائمة لتُعتمد من جديد.",
        yes: "أؤكّد أن المال لم يخرج",
        done: "عادت القائمة تنتظر الاعتماد.",
      },
    },

    // قائمة البنك المطبوعة
    print: {
      title: "قائمة التحويل البنكي",
      batch: "رقم التحويل",
      to: "المستفيد",
      account: "الحساب",
      month: "حتى نهاية",
      count: "عدد الأسطر",
      total: "المبلغ الواجب تحويله",
      no: "السطر",
      code: "رمز الملفّ",
      amount: "المبلغ",
      note: "تحويلٌ واحد بالمجموع. لا أسماء أطفالٍ في هذه القائمة.",
      authorised: "اعتمدها",
      made: "نفّذها في البنك",
      ref: "رقم التحويل في البنك",
      day: "اليوم",
      sign: "التوقيع",
    },

    // كشف مزوّد الدفع
    importTitle: "كشف مزوّد الدفع",
    importLead:
      "نزّل كشف الإيداعات من مزوّد الدفع واحفظه CSV بهذه الأعمدة وحدها. لا تُضِف اسم كافلٍ ولا بريده.",
    importWho:
      "من يرفع الكشف لا يعتمد التحويل الذي تدخله دفعاته، فالأفضل أن يرفعه من يجهّز القائمة.",
    template: "نزّل النموذج الفارغ",
    file: "اختر ملفّ الكشف",
    fileOther: "اختر ملفّاً آخر",
    checking: "يُراجع الملفّ…",
    checked: (ok: number, all: number) => `${ok} من ${all} صفّاً جاهزٌ للحفظ. لم يُحفظ شيء بعد.`,
    checkedNone: "لا صفّ جديداً في هذا الملفّ. لا يلزم حفظه.",
    checkedBad: "لا صفّ جاهزاً للحفظ. صحّح ما يلي في الملفّ ثم اختره من جديد.",
    commit: (n: number) => `احفظ الصفوف الجاهزة (${n})`,
    saved: (n: number) => `حُفظ. ${payments(n)} صار مالها مُثبتاً، وتظهر الآن مع الجاهز للتحويل.`,
    rowNo: (n: number) => `الصفّ ${n}`,
    allRows: "كلّ الصفوف",
    old: (net: string, day: string, ref: string) => `المسجّل: صافٍ ${net} في ${day}، إيداع ${ref}.`,
    oldInBatch: "هذا الإثبات داخل تحويلٍ قائم، فلا يُلغى من هنا.",
    oldAdmin: "يلغي الإثبات القديم أحد المشرفين في الإدارة.",
    voidOld: "ألغِ الإثبات القديم",
    voidLead: "بعد إلغائه ارفع الملفّ من جديد ليُسجَّل الصفّ بأرقامه الصحيحة.",
    voidYes: "ألغِه",
    voided: "أُلغي الإثبات القديم. ارفع الملفّ من جديد.",

    // الإعداد
    settingsTitle: "إعداد التحويل",
    settingsLead:
      "يقترح مشرفٌ هذه القيم ويفعّلها مشرفٌ آخر. الخطوات الثلاث لأشخاصٍ مختلفين، فلا ينفرد أحدٌ بالمال.",
    settingStatus: {
      proposed: "ينتظر التفعيل",
      active: "فعّال",
      refused: "رُفض",
      retired: "حلّ غيره محلّه",
    },
    noSettings: "لا إعداد لهذه الدولة بعد.",
    newSetting: "اقترح إعداداً",
    replaceSetting: "اقترح إعداداً يحلّ محلّه",
    org: "الجهة الميدانية المستلمة",
    noOrgs: "لا جهة معتمدة لها حسابٌ في هذه الدولة. اعتمدها أولاً من «الجهات».",
    choose: "اختر",
    feePolicy: "من يتحمّل رسوم مزوّد الدفع؟",
    fee_wamy: "الندوة، فيصل الطفلَ المبلغ كاملاً",
    fee_deducted: "تُخصم من المبلغ، ويُقال ذلك للكافل",
    accountRef: "مرجع حساب الجهة البنكي",
    accountHint: "اسم المستفيد وآخر أربعة أرقام. لا تكتب رقم الحساب كاملاً.",
    startMonth: "أوّل شهرٍ تُحسب دفعاته",
    days: "نبّه الإدارة إن بقيت دفعةٌ بلا تحويلٍ أكثر من",
    daysUnit: "يوماً",
    who: {
      preparers: {
        title: "من يجهّز القائمة",
        hint: "من فريق الدولة أو الإدارة",
      },
      approvers: { title: "من يعتمد ويحوّل من البنك", hint: "من الإدارة" },
      confirmers: {
        title: "من يؤكّد الوصول",
        hint: "مشرف الدولة أو من الإدارة",
      },
    },
    role: {
      admin: "الإدارة",
      supervisor: "مشرف الدولة",
      data_entry: "مدخل بيانات",
      accountant: "المحاسب",
    },
    noFactor: "بلا تحقّقٍ بخطوتين",
    takenIn: "اختير في خطوةٍ أخرى",
    noPeople: "لا أحد بهذا الدور بعد.",
    propose: "أرسل للتفعيل",
    proposed: "أُرسل الإعداد، ويفعّله مشرفٌ آخر.",
    proposedBy: (who: string, day: string) => `اقترحه ${who} في ${day}`,
    proposedMine: "اقترحته أنت، فيفعّله مشرفٌ آخر.",
    peopleKnown: "أعرف هؤلاء كلّهم، وهم أشخاصٌ مختلفون",
    activatedBy: (day: string) => `فُعّل في ${day}، فعّله`,
    settingSince: (day: string) => `قُرّر في ${day}، قرّره`,
    activate: "فعّل الإعداد",
    refuse: "ارفضه",
    activated: "فُعّل الإعداد. يُفتح تحصيل كفالات أطفال هذه الجهة، وتُجهَّز تحويلاتها.",
    refused: "رُفض الإعداد.",
    alertAfter: (n: number) => `تنبيهٌ بعد ${n} يوماً`,

    // المحجوز
    holdsTitle: "المحجوز",
    holdsLead:
      "طفلٌ أو دفعةٌ أو جهةٌ لا يخرج لها مالٌ حتى يُرفع الحجز. السبب للإدارة وحدها، ولا يراه الكافل ولا الجهة.",
    holdsNone: "لا شيء محجوز في هذه الدولة.",
    holdScope: { org: "الجهة كلّها", child: "الطفل", payment: "دفعةٌ واحدة", guest: "دفعةٌ واحدة" },
    holdSince: (day: string) => `منذ ${day}`,
    hold: "احجز",
    holdWhat: "ما الذي يُحجز؟",
    holdChild: (child: string) => `كلّ دفعات ${child}`,
    holdPayment: "هذه الدفعة وحدها",
    holdReason: "السبب",
    holdNote: "ملاحظةٌ لمن يرفع الحجز",
    holdYes: "احجز",
    holdOrg: "احجز كلّ دفعات هذه الجهة",
    held: "حُجز. لا يدخل تحويلاً حتى يُرفع الحجز.",
    heldSent: (n: number) =>
      `حُجز. لكنّ ${payments(n)} خرجت في تحويلٍ سابق قبل الحجز، فتابعها مع الجهة.`,
    lift: "ارفع الحجز",
    lifted: "رُفع الحجز.",
    liftOfficer: "يرفعه مسؤول الحماية.",
    movedTitle: "أشهرٌ دُفعت قبل أن ينتقل الطفل",
    movedLead:
      "دُفعت والطفل عند جهةٍ لم يُفتح تحويلها، فلا يعرف النظام أسُلّمت له باليد أم لا. لا يُرسل منها شيء حتى تقول.",
    movedAsk: (n: number) =>
      `دُفعت قبل أن ينتقل أطفالها إلى جهتهم اليوم: ${payments(n)}. لا تُرسل حتى يقول مديرٌ أسُوّيت أم لا.`,
    movedOpen: "أجب عنها",
    movedFrom: (from: string, to: string) => `من ${from} إلى ${to}`,
    movedFromOld: "جهةٍ سابقة",
    movedMonths: "الأشهر المقصودة",
    movedPick: "اختر شهراً واحداً على الأقلّ.",
    movedSettled: "سُوّيت باليد",
    movedSettledLead: "وصلت إلى الطفل خارج النظام. لن تُرسل، ولن يُنبَّه عليها.",
    movedSend: "لم تُسوَّ، فتُرسل له",
    movedSendLead: "تدخل التحويل القادم إلى جهته اليوم، بمن يجهّزه ومن يعتمده.",
    movedSaid: {
      outside: "قيل إنها سُوّيت باليد، فلا تُرسل.",
      send: "قيل إنها لم تُسوَّ، فتدخل التحويل القادم.",
    },
    movedLine: (org: string) => `دُفعت والطفل عند ${org}، قبل أن ينتقل إلى هذه الجهة.`,
    movedLineSaid: "وقال مديرٌ إنها لم تُسوَّ هناك.",
  },
  en: {
    lead: "Every paid sponsorship is sent to its child's organization: one person prepares the list, a second authorises it and makes the bank transfer, the organization hands over to each family with a slip, and a third person confirms.",
    country: "Country",
    loadFailed: "The transfers could not be read. The figures are missing, not zero.",
    retry: "Try again",
    notReady: "The transfer screens need the database update first (step 1 of the launch runbook).",
    noCountry:
      "You have no transfer role in any country. A country supervisor adds you to the team.",
    back: "All transfers",
    cancelForm: "Go back",
    wait: "One moment…",
    showAll: (n: number | string) => `Show all (${n})`,

    turnsTitle: "Waiting for you now",
    turnsNone: "No step is waiting for you now.",
    turn: {
      submit: "Check the list and submit it for approval",
      authorise: "Check the list and authorise it",
      record: "Make the bank transfer, then record it",
      confirm: "Open the slips and confirm receipt",
      recheck: "Someone said the money did not leave: check the bank and decide",
      accept: "Check the amount that reached the organization, then accept it",
      gap: "Less money came back than it should: account for the rest",
      moved:
        "Months of children who moved to this organization: say if their first organization settled them or if they are sent",
      moved_nobody:
        "Months of children who moved to this organization, and nobody can answer for them: every admin owns one of the two organizations. A new admin who owns neither is needed.",
    },

    setupTitle: "What is needed before the first transfer",
    setup: {
      officer: {
        title: "The safeguarding officer",
        text: "No money goes to an organization until the platform has an active safeguarding officer. Another admin names them under Communications.",
      },
      settings: {
        title: "Transfer settings for this country",
        text: "Which organization receives, who prepares, who authorises and who confirms. One admin proposes and another activates.",
      },
      statement: {
        title: "The payment provider's statement",
        text: "A file from the payment provider that proves the money reached WAMY's account. No payment joins a transfer without it.",
      },
      prepare: {
        title: "Prepare the list",
        text: "One press gathers the ready payments into a list, and shows what stayed out and why.",
      },
    },
    setupWaiting: "The settings are proposed and wait for another admin to activate them.",
    setupTeam: "The administration completes this. Nothing for you to do now.",
    setupDone: "Done",
    setupNow: "The step now",
    openSettings: "Open transfer settings",
    openImport: "Open the provider statement",

    orgsTitle: "Organizations",
    coverage: {
      ready: "Ready to send",
      open: "In a transfer not recorded yet",
      out: "Not ready",
      sent: "Sent",
      before: "Paid before the start month",
      part: "Partly spent from the fund ledger",
    },
    inLedger: "These stay in the fund ledger, not in this transfer:",
    whyOut: "Why are they not ready?",
    noPayments: "No payments for this organization since the start month.",
    upTo: "Paid up to the end of",
    prepare: "Prepare the transfer",
    prepareNote: pluralOf({
      one: "{0} payment in one list, which you check before you submit it.",
      other: "{0} payments in one list, which you check before you submit it.",
    }),
    inCurrency: (cur: string) => `In ${cur}`,
    prepareOther: "One of the people named in the transfer settings prepares it.",
    nothingReadyTeam: "No payment is ready now.",
    nothingReady:
      "No payment is ready now. Upload the latest provider statement and they appear here.",
    openBatch: (no: string) => `Open transfer ${no}`,
    prepared: (no: string) => `Transfer ${no} is prepared. Check it, then submit it for approval.`,
    noSetting: pluralOf({
      one: "{0} payment is for a child whose organization has no transfer settings. It is not sent until those exist.",
      other:
        "{0} payments are for children whose organization has no transfer settings. They are not sent until those exist.",
    }),
    batchesTitle: "Transfers",
    noBatches: "No transfer in this country yet.",
    batchOf: (month: string, org: string) => `${month}, ${org}`,
    lines: pluralOf({ one: "{0} month of sponsorship", other: "{0} months of sponsorship" }),
    kids: pluralOf({ one: "{0} child", other: "{0} children" }),
    linesAndKids: (lines: string, kids: string) => `${lines}, ${kids}`,
    handovers: pluralOf({ one: "{0} handover", other: "{0} handovers" }),
    payments: pluralOf({ one: "{0} payment", other: "{0} payments" }),
    confirmedOf: (n: number, of: number) => `${n} of ${of} confirmed`,
    rowBack: (sum: string) => `${sum} of it came back`,
    rowLost: (sum: string) => `${sum} will not come back`,
    rowShort: "Less arrived than was sent",
    waitingFamily: pluralOf({
      one: "The amount of {0} handover stays with the organization until the family is reached",
      other:
        "The amounts of {0} handovers stay with the organization until the families are reached",
    }),
    dayCount: pluralOf({ zero: "sent today", one: "{0} day ago", other: "{0} days ago" }),
    status: {
      draft: "Draft",
      submitted: "Waiting for approval",
      authorised: "Authorised, waiting for the bank",
      recorded: "Sent",
      cancelled: "Cancelled",
    } as Record<BatchStatus, string>,
    closed: "Complete",

    batchTitle: (month: string, org: string) => `${month} transfer to ${org}`,
    stepsTitle: "Where this transfer is",
    stepOf: (n: number, of: number) => `Step ${n} of ${of}`,
    stepsAll: "Who did each step",
    step: {
      prepared: "Preparing the list",
      submitted: "Sending for approval",
      authorised: "Authorisation",
      recorded: "Bank transfer",
      received: "Arrival at the organization",
      handed: "Handover to families",
      confirmed: "Confirming receipt",
    } as Record<StepName, string>,
    by: { you: "You", staff: "A named person", org: "The organization" },
    ofRows: (n: number, of: number) => `${n} of ${of}`,
    ofBack: (n: number) => `${n} came back`,
    ofKept: (n: number) => `${n} waiting for the family`,
    stepState: { done: "Done", now: "Now", todo: "Later" },

    nextTitle: "Next step",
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
        title: "A child's amount came back short",
        text: "The child's payment is not sent again until the whole amount is accounted for. If the rest came back to WAMY's account, record it. If it never will (a bank charge, for example), record it as a shortfall that WAMY bears.",
      },
      confirm: {
        title: "Open each slip, then confirm receipt",
        text: "Read the amount, the date and the signature in the photo. No child is confirmed before their slip is opened, and there is no button that confirms them all.",
      },
      decide_return: {
        title: "Money came back, and needs your confirmation",
        text: "Look at the bank statement: did this amount arrive under this reference? Confirm it if it did, refuse it if it did not.",
      },
      decide_shortfall: {
        title: "Money that will not come back needs your decision",
        text: "A child's amount came back short, and someone recorded that the rest will not come back. Agreeing means WAMY bears it, so a person other than the one who proposed it decides.",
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
    waitFor: { prepare: "Who prepares", approve: "Who authorises", confirm: "Who confirms" },
    closedRest: "Nothing is left to do.",
    closedKept:
      "When the organization records the handover, the transfer opens again to confirm the slip.",
    waitTeam: "One of the people named in the transfer settings does this.",
    waitCount: pluralOf({
      one: "{0} handover waiting for confirmation.",
      other: "{0} handovers waiting for confirmation.",
    }),
    leftCount: pluralOf({ one: "{0} handover left.", other: "{0} handovers left." }),
    changedCount: pluralOf({ one: "{0} payment changed.", other: "{0} payments changed." }),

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
      lead: "WAMY bears this difference. No child's share is reduced.",
      leadRate:
        "Each child's share is counted from the amount that arrived, and the slips are confirmed against it.",
      yes: "Accept the amount",
      reason: "What did you see on the bank advice?",
      done: "The amount that reached the organization is accepted.",
      by: "Accepted by",
    },
    notSentBy: (who: string, day: string) =>
      `${who} recorded on ${day} that the money did not leave`,
    recheckYes: "Yes, the money left",
    recheckNo: "It did not leave, authorise again",
    recheckChanged:
      "If it did not leave, return the list to the person who prepared it: some of its payments changed, so it cannot be authorised as it is.",
    recordForWhy: "Why are you recording it?",
    recordForHint: (who: string) =>
      `A reason is asked because someone else authorised it (${who}). Write what you saw on the bank statement.`,
    recordForNot: "And if the money did not leave the bank:",
    cameShort: (back: string, of: string, missing: string) =>
      `${back} of ${of} came back, and ${missing} is missing.`,
    cameUnknown: (back: string) =>
      `${back} came back. The full share and what is missing from it are known once the amount that reached the organisation is accepted.`,
    shortfall: {
      button: "The rest will not come back",
      lead: (amount: string) =>
        `This records a shortfall of ${amount} that WAMY bears. Another person agrees to it, then the child's payment is ready to be sent again.`,
      part: (amount: string) =>
        `The other ${amount} was lost before it reached the organization. Accepting the amount that arrived settles it, not this step.`,
      yes: "Record the shortfall",
      reason: "Why will the rest not come back?",
      saved: "The shortfall is recorded and waits for another person to agree.",
    },
    restBack: "The rest came back to the account",

    askTitle: (total: string, org: string) => `Authorise sending ${total} to ${org}?`,
    askLocks: "From now on the list is locked: no edits and no cancelling.",
    askThen: "Then transfer this exact amount from the bank, in one transfer.",
    askLast: "Then record the bank reference here, and the organization sees the list.",
    askYes: "Yes, authorise and lock the list",
    askNo: "Not now",

    bankRef: "Reference on the bank advice",
    bankAmount: (cur: string) => `Amount on the bank advice (${cur})`,
    bankDay: "Transfer day",
    recordTotal: (total: string) =>
      `The list total is ${total}. The bank advice must match it exactly.`,
    account_ref: "Organization's account",

    sumsTitle: "How the total adds up",
    sum: {
      paid: "Paid by sponsors",
      held: pluralOf({
        one: "Kept out of the list ({0} payment)",
        other: "Kept out of the list ({0} payments)",
      }),
      heldNoMoney: pluralOf({
        one: "{0} payment stayed out of the list and is not part of this total.",
        other: "{0} payments stayed out of the list and are not part of this total.",
      }),
      refunded: "Refunded to payers",
      fee: "Payment provider fee",
      feeBorne: (fee: string) =>
        `The payment provider fee of ${fee} is borne by WAMY, so it is not taken from the children.`,
      total: "To transfer to the organization",
    },
    sumsBroken:
      "The figures on this screen do not add up. Do not authorise or transfer, and report the transfer number to the administration.",
    after: {
      title: "The amount held by the organization",
      sent: "Sent to it",
      received: "Reached its account",
      left: "Not handed over yet",
      waiting: "Kept for families not reached",
      none: "Arrival not recorded yet",
      bounced: "Returned by the bank before it arrived",
      gap: "Returned by the bank and not seen in WAMY's account",
      remainder: "Left from rounding the shares down to what can be handed in cash",
    },
    corrections: "Refunded after sending, borne by WAMY",
    correction: (line: number, amount: string) => `Line ${line}: ${amount}`,

    linesTitle: (count: string) => `The list (${count})`,
    line: (n: number | string) => `Line ${n}`,
    how: "Details",
    paid: "Paid",
    refunded: "Refunded",
    fee: "Fee",
    sent: "To send",
    resent: "Sent before and returned. This sends it again.",
    excludedTitle: pluralOf({
      one: "Kept out of the list ({0} payment)",
      other: "Kept out of the list ({0} payments)",
    }),
    excludedTeam: "The administration knows the reason for each one.",
    toConfirm: pluralOf({
      one: "Waiting for your confirmation ({0} handover)",
      other: "Waiting for your confirmation ({0} handovers)",
    }),
    others: (count: string) => `The rest of the list (${count})`,
    bankTitle: "What to enter at the bank",
    printList: "Print the bank list",
    printNote: "It holds each child's file code and amount, with no name.",
    printAgain: "Print the list",
    logTitle: "Record of this transfer",
    exportTitle: "Export transfers",

    rowState: {
      todo: "Waiting for the organization's record",
      handed: "Handed over, to be confirmed",
      problem: "Could not be handed over",
      delivered: "Receipt confirmed",
      waiting_family: "Kept until the family is reached",
      returned: "Money returned",
      return_pending: "Returned money to be confirmed",
    },
    problem: {
      family_unreachable: "The organization could not reach the family",
      child_left: "The child is no longer with the organization",
      other: "Another reason. Ask the organization",
    },
    handedOn: (day: string, amount: string) => `${amount} handed over on ${day}`,
    sentPart: (amount: string) => `${amount} sent`,
    dueIs: (due: string) => `${due} due`,
    shortBy: "Less than the amount due was handed over. Ask the organization to complete it.",
    openSlip: "Open the slip",
    closeSlip: "Close the slip",
    slipOf: (child: string) => `Slip for ${child}`,
    slipPdf: "Open the slip file in a new window",
    slipFull: "Enlarge the photo in a new window",
    slipFailed: "The photo could not be shown. Open it in a new window or try again.",
    slipAgain: "Open the slip again",
    refuseSlip: "The slip does not match",
    refuseSlipLead:
      "The row goes back to the organization with what you write, so they record it again with a correct photo.",
    refuseSlipWhy: "What does not match?",
    refuseSlipDone: (child: string) => `${child}'s slip went back to the organization to correct.`,
    slipRefused: (why: string) => `The slip went back to the organization: ${why}`,
    confirmedBy: "Confirmed by",
    confirm: "Confirm receipt",
    confirmFirst: "Open the slip first",
    confirmLater:
      "This slip is confirmed once the amount that reached the organization is accepted.",
    confirmed: (child: string) => `Receipt confirmed for ${child}.`,
    allClosed: "The whole transfer is complete.",
    acceptWait: "Accept the wait",
    acceptWaitLead:
      "The child's amount stays with the organization until the family is reached. The sponsor is not told that it arrived.",
    waited: (child: string) => `The amount for ${child} is kept until the family is reached.`,
    recordReturn: "Record that the money came back",
    recordReturnLead:
      "Only once you see it on the bank statement, with the amount that really arrived. Another person confirms it. If the whole amount came back, the payment is ready to be sent again.",
    recordRestLead: (amount: string) =>
      `Record it once you see ${amount} back in WAMY's account on the bank statement. Another person confirms it.`,
    returnSaved: "The returned money is recorded and waits for another person to confirm it.",
    returnDay: "Day it reached WAMY's account",
    returnRef: "Reference on the bank statement",
    returnAmount: (cur: string) => `Amount (${cur})`,
    returnsTitle: "Money returned by the organization",
    returnsShort: "Money returned by the organization, and money that will not come back",
    returnLine: (n: number) => `Amount of line ${n}`,
    returnGap: (n: number) => `of line ${n} will not come back`,
    returnRest: "The rest of the amount",
    returnState: {
      proposed: "To be confirmed",
      confirmed: "Arrival confirmed",
      refused: "Refused",
    },
    shortState: { proposed: "To be decided", confirmed: "WAMY bears it", refused: "Refused" },
    returnMine: "You recorded it, so someone else decides.",
    returnLater:
      "Confirmed once the amount that reached the organization is accepted, because the child's share is counted from it.",
    returnWhy: "What did you see on the bank statement?",
    returnYes: "It arrived, confirm it",
    returnNo: "It did not arrive, refuse it",
    returnDecided: {
      confirmed: "The returned money is confirmed.",
      partly:
        "This amount is confirmed. Part of the child's amount is still missing, and one of the approvers records it.",
      refused: "Refused. The money did not arrive.",
    },
    shortWhy: "Why is this your decision?",
    shortYes: "I agree, WAMY bears it",
    shortNo: "I do not agree, ask for the rest",
    shortDecided: {
      confirmed: "The shortfall is agreed, and WAMY bears it.",
      refused: "The shortfall is refused. The rest is asked from the organization or the bank.",
    },

    reason: "Reason",
    reasonHint:
      "One sentence for whoever reviews this later. Do not write a child's name or family details.",
    more: "Other options",
    backStep: {
      return: {
        button: "Return it to the person who prepared it",
        lead: "It becomes a draft again, to be refreshed and submitted again.",
        yes: "Return the list",
        done: "The list was returned to the person who prepared it.",
      },
      cancel: {
        button: "Cancel this transfer",
        lead: "No money has left yet. All its payments become ready again for a new transfer.",
        yes: "Cancel the transfer",
        done: "The transfer was cancelled.",
      },
      not_sent: {
        button: "The bank transfer was not made",
        lead: "If the person who authorised it cannot make the transfer, check with them and on the bank statement that no money left, then write that here. The list waits for approval again.",
        yes: "I confirm no money left",
        done: "The list is waiting for approval again.",
      },
    },

    print: {
      title: "Bank transfer list",
      batch: "Transfer number",
      to: "Beneficiary",
      account: "Account",
      month: "Up to the end of",
      count: "Number of lines",
      total: "Amount to transfer",
      no: "Line",
      code: "File code",
      amount: "Amount",
      note: "One transfer for the total. This list holds no child's name.",
      authorised: "Authorised by",
      made: "Made at the bank by",
      ref: "Bank reference",
      day: "Day",
      sign: "Signature",
    },

    importTitle: "Payment provider statement",
    importLead:
      "Download the payout statement from the payment provider and save it as CSV with these columns only. Do not add a sponsor's name or email.",
    importWho:
      "Whoever uploads the statement cannot authorise the transfer its payments join, so the person who prepares the list should upload it.",
    template: "Download the empty template",
    file: "Choose the statement file",
    fileOther: "Choose another file",
    checking: "Checking the file…",
    checked: (ok: number, all: number) =>
      `${ok} of ${all} rows are ready to save. Nothing is saved yet.`,
    checkedNone: "There is no new row in this file. It does not need saving.",
    checkedBad:
      "No row is ready to save. Correct the rows below in the file, then choose it again.",
    commit: pluralOf({ one: "Save {0} proof", other: "Save {0} proofs" }),
    saved: pluralOf({
      one: "{0} proof saved. Its payment is ready to send.",
      other: "{0} proofs saved. Their payments are ready to send.",
    }),
    rowNo: (n: number) => `Row ${n}`,
    allRows: "All rows",
    old: (net: string, day: string, ref: string) =>
      `On record: net ${net} on ${day}, payout ${ref}.`,
    oldInBatch: "This proof is inside a transfer that stands, so it cannot be voided here.",
    oldAdmin: "An admin voids the old proof.",
    voidOld: "Void the old proof",
    voidLead: "After that, upload the file again so the row is saved with the right figures.",
    voidYes: "Void it",
    voided: "The old proof is void. Upload the file again.",

    settingsTitle: "Transfer settings",
    settingsLead:
      "One admin proposes these values and another activates them. The three steps belong to different people, so nobody handles the money alone.",
    settingStatus: {
      proposed: "Waiting for activation",
      active: "Active",
      refused: "Refused",
      retired: "Replaced",
    },
    noSettings: "No settings for this country yet.",
    newSetting: "Propose settings",
    replaceSetting: "Propose replacement settings",
    org: "Field organization that receives",
    noOrgs:
      "No approved organization has an account in this country. Approve one under Organizations first.",
    choose: "Choose",
    feePolicy: "Who bears the payment provider fee?",
    fee_wamy: "WAMY, so the child receives the full amount",
    fee_deducted: "It is deducted from the amount, and the sponsor is told",
    accountRef: "Reference of the organization's bank account",
    accountHint: "Beneficiary name and last four digits. Do not write the full account number.",
    startMonth: "First month whose payments count",
    days: "Alert the administration when a payment has waited without a transfer for more than",
    daysUnit: "days",
    who: {
      preparers: { title: "Who prepares the list", hint: "Country team or administration" },
      approvers: { title: "Who authorises and makes the bank transfer", hint: "Administration" },
      confirmers: { title: "Who confirms receipt", hint: "Country supervisor or administration" },
    },
    role: {
      admin: "Administration",
      supervisor: "Country supervisor",
      data_entry: "Data entry",
      accountant: "Accountant",
    },
    noFactor: "No second factor",
    takenIn: "Chosen in another step",
    noPeople: "Nobody has this role yet.",
    propose: "Send for activation",
    proposed: "The settings were sent. Another admin activates them.",
    proposedBy: (who: string, day: string) => `Proposed by ${who} on ${day}`,
    proposedMine: "You proposed it, so another admin activates it.",
    peopleKnown: "I know all of these people, and they are different people",
    activatedBy: (day: string) => `Activated on ${day} by`,
    settingSince: (day: string) => `Decided on ${day} by`,
    activate: "Activate the settings",
    refuse: "Refuse them",
    activated:
      "The settings are active. Sponsorship payments for this organization's children open, and its transfers can be prepared.",
    refused: "The settings were refused.",
    alertAfter: (n: number) => `Alert after ${n} days`,

    holdsTitle: "Held",
    holdsLead:
      "A child, a payment or an organization that no money leaves for until the hold is lifted. The reason is for the administration only. Sponsors and organizations do not see it.",
    holdsNone: "Nothing is held in this country.",
    holdScope: {
      org: "The whole organization",
      child: "The child",
      payment: "One payment",
      guest: "One payment",
    },
    holdSince: (day: string) => `Since ${day}`,
    hold: "Hold",
    holdWhat: "What is held?",
    holdChild: (child: string) => `All payments for ${child}`,
    holdPayment: "This payment only",
    holdReason: "Reason",
    holdNote: "A note for whoever lifts the hold",
    holdYes: "Hold",
    holdOrg: "Hold all payments of this organization",
    held: "Held. It joins no transfer until the hold is lifted.",
    heldSent: pluralOf({
      one: "Held. {0} payment had already left in an earlier transfer, so follow it up with the organization.",
      other:
        "Held. {0} payments had already left in an earlier transfer, so follow them up with the organization.",
    }),
    lift: "Lift the hold",
    lifted: "The hold was lifted.",
    liftOfficer: "The safeguarding officer lifts it.",
    movedTitle: "Months paid before the child moved",
    movedLead:
      "They were paid while the child was with an organization whose transfers were not open, so the platform does not know whether they were handed over by other means. Nothing of them is sent until you say.",
    movedAsk: pluralOf({
      one: "{0} payment was made before its child moved to today's organization. It is not sent until an administrator says whether it was settled.",
      other:
        "{0} payments were made before their children moved to today's organization. They are not sent until an administrator says whether they were settled.",
    }),
    movedOpen: "Answer for them",
    movedFrom: (from: string, to: string) => `From ${from} to ${to}`,
    movedFromOld: "an earlier organization",
    movedMonths: "The months meant",
    movedPick: "Choose at least one month.",
    movedSettled: "Settled by other means",
    movedSettledLead:
      "It reached the child outside the platform. It will not be sent, and no alert follows it.",
    movedSend: "Not settled, so send it",
    movedSendLead:
      "It enters the next transfer to the organization the child is with today, prepared and authorised as usual.",
    movedSaid: {
      outside: "Recorded as settled by other means. It is not sent.",
      send: "Recorded as not settled. It enters the next transfer.",
    },
    movedLine: (org: string) =>
      `Paid while the child was with ${org}, before moving to this organization.`,
    movedLineSaid: "An administrator said it was not settled there.",
  },
});
export type TransfersCopy = (typeof TRANSFERS_COPY)["ar"];

/** عدد الأسطر: الأطفال وحدهم حين يكون لكلٍّ شهر، والأشهر والأطفال معاً حين يختلفان. */
export const countLines = (
  c: Pick<(typeof TRANSFERS_COPY)["ar"], "lines" | "kids" | "linesAndKids">,
  n: number,
  kids: number,
) => (kids === n ? c.kids(n) : c.linesAndKids(c.lines(n), c.kids(kids)));
