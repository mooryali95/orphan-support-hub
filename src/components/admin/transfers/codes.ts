import { defineCopy, pluralOf } from "@/lib/locale";
import type { HoldCode, SettlementRowCode, TransferCode } from "@/lib/transfers";

/**
 * كلّ رمزٍ من دوالّ التحويل، مترجماً مرّةً واحدة: ما حدث، ثم ما يُفعل. لا يُكتب رمزٌ منها في مكانٍ آخر.
 * ما أعادته القاعدة مع الرفض (مبلغ، عدد) يدخل الجملة من `refusalText`.
 * رموز الجهة الميدانية تخاطبها بالجمع، وبقيّتها تخاطب من يعمل في الإدارة أو فريق الدولة.
 */
export type Refusal = {
  /** ما حدث. `count` عددٌ جاء مع الرفض، و`a` و`b` مبلغان مكتوبان بعملتهما. */
  what: string | ((count: number, a: string, b: string) => string);
  /** ما يُفعل. وما قاله الرفض ممّا يُكتب (مبلغٌ أو يوم أو عملة) يدخل الجملة، وإلا فالجملة بلا رقم. */
  next: string | ((h: Hint) => string);
};
type Hint = Partial<Record<"left" | "least" | "most" | "write" | "from" | "currency", string>>;

type Codes = {
  /** زرّ «يلزم التحقّق بخطوتين». */
  account: string;
  errors: Record<TransferCode, Refusal>;
  hold: Record<HoldCode, string>;
  row: Record<SettlementRowCode, Refusal>;
};

const ar: Codes = {
  account: "افتح حسابي",
  errors: {
    mfa_required: {
      what: "يلزم التحقّق بخطوتين لهذه الخطوة.",
      next: "فعّل المصادقة الثنائية من حسابك أو أدخل رمزها، ثم عد إلى هنا.",
    },
    not_authorised: {
      what: "ليست لديك صلاحية هذه الخطوة.",
      next: "اطلبها من أحد المشرفين في الإدارة.",
    },
    not_found: {
      what: "لا تحويل متاحاً لك هنا.",
      next: "حدّث الصفحة. إن بقي كذلك فاسأل الإدارة عن دورك في هذه الدولة.",
    },
    not_named: {
      what: "لست من الأشخاص المسمّين لهذه الخطوة.",
      next: "يعملها أحد المسمّين في إعداد التحويل، ويغيّره مشرفان من الإدارة.",
    },
    same_person: {
      what: "شاركت في خطوةٍ سابقة من هذا التحويل.",
      next: "يكمل هذه الخطوة شخصٌ آخر لم يشارك. هذا الفصل يحمي المال ويحميك. وإن لم يُسمَّ لها غيرك، كمعتمِدٍ طلب إعادة المال ثم جُهّز ليُرسل ثانية، فالطريق: إعدادٌ جديد فيه اسمٌ ثانٍ لها، ثم يُلغى هذا التحويل قبل أن يخرج ويُجهَّز من جديد.",
    },
    same_admin: {
      what: "أنت من اقترح هذا الإعداد.",
      next: "يفعّله أو يرفضه مشرفٌ آخر.",
    },
    person_is_org: {
      what: "صاحب حساب الجهة الميدانية لا يعمل خطوةً في مالها.",
      next: "يعملها شخصٌ لا صلة له بالجهة التي تستلم المال.",
    },
    other_approver: {
      what: "اعتمد هذا التحويل مشرفٌ آخر.",
      next: "يسجّله من اعتمده بعد أن يحوّل من البنك.",
    },
    officer_only: {
      what: "يرفع هذا الحجز مسؤول الحماية.",
      next: "تواصل معه من طابور الحماية في «التواصل».",
    },
    refund_recorded: {
      what: "سُجّل ردّ هذا المبلغ من البنك إلى صاحبه، فلا يُرفع حجزه.",
      next: "يؤكّد الردَّ مديرٌ آخر من صندوق القرارات، أو يقول إنه لم يخرج، وعندها يُطلب قرار الشهر من جديد.",
    },
    refund_told: {
      what: "قيل لصاحب هذه الدفعة إنها تُرد إليه، فلا يُرفع حجزها وحده.",
      next: "اطلب قرار الشهر من جديد من زرّه في «المحجوز». يجيبه في صندوق القرارات مديرٌ غير من وعد بالرد، ويصل الكافلَ سطرٌ إن تغيّر القرار.",
    },
    already_asked: {
      what: "طُلب قرار هذا الشهر من جديد قبلك، وما زال ينتظر.",
      next: "يجيبه في صندوق القرارات مديرٌ غير من وعد بالرد.",
    },
    refund_only: {
      what: "قيل لصاحب هذا المبلغ إنه يُرد إليه، ولا طريق له غير الرد.",
      next: "ردّه من بند الرد في صندوق القرارات. وحين يُرد يزول حجزه من نفسه.",
    },
    refund_disputed: {
      what: "نازع صاحب هذه الدفعة خصمها عند بنكه، فلا يُقرَّر فيها شيء الآن.",
      next: "انتظر جواب البنك. إن كسبنا المنازعة فسجّل ذلك من بندها في صندوق القرارات، وتعود الدفعة إلى ما قُرّر لها.",
    },
    not_officer: {
      what: "سبب «حماية الطفل» لمسؤول الحماية وحده.",
      next: "اختر «قيد المراجعة» واكتب ملاحظةً عامة، وأبلغ مسؤول الحماية.",
    },
    reason_required: {
      what: "السبب قصيرٌ أو ناقص.",
      next: "اكتب جملةً واضحة يفهمها من يراجع بعدك.",
    },
    note_required: {
      what: "الملاحظة قصيرةٌ أو ناقصة.",
      next: "اكتب جملةً تكفي من يرفع الحجز لاحقاً.",
    },
    bad_country: {
      what: "هذه الدولة ليست من الدول الأساسية.",
      next: "اختر دولةً من القائمة.",
    },
    bad_org: {
      what: "الجهة ليست معتمدةً في هذه الدولة، أو لا حساب لها بعد.",
      next: "اعتمد الجهة أولاً من «الجهات»، ثم عد إلى هنا.",
    },
    bad_policy: { what: "لم تُحدَّد سياسة الرسوم.", next: "اختر من يتحمّل رسوم الدفع." },
    bad_account: {
      what: "مرجع الحساب البنكي غير صالح.",
      next: "اكتب اسم المستفيد وآخر أربعة أرقام، لا رقم الحساب كاملاً.",
    },
    bad_start_month: {
      what: "شهر البداية غير صالح.",
      next: "اختر أوّل شهرٍ تُحسب دفعاته في التحويل.",
    },
    bad_days: { what: "مهلة التنبيه بين 7 أيّام و90 يوماً.", next: "اكتب عدداً بينهما." },
    bad_people: {
      what: "كلّ خطوةٍ يلزمها شخصٌ واحد على الأقلّ وخمسةٌ على الأكثر.",
      next: "راجع الأسماء في الخطوات الثلاث.",
    },
    people_unknown: {
      what: "لم تقل إنك تعرف المسمّين الثلاثة.",
      next: "تأكّد أنهم أشخاصٌ حقيقيون مختلفون، ثم ضع العلامة وفعّل الإعداد.",
    },
    role_mismatch: {
      what: "أحد المسمّين ليس له الدور المطلوب.",
      next: "المعتمِد مشرفٌ في الإدارة، والمجهِّز من فريق الدولة، والمؤكِّد مشرف الدولة أو مشرفٌ في الإدارة.",
    },
    person_without_mfa: {
      what: "أحد المسمّين لم يفعّل التحقّق بخطوتين.",
      next: "اطلب منه تفعيله من حسابه، ثم فعّل الإعداد.",
    },
    no_safeguarding_officer: {
      what: "يلزم أن يكون مسؤول الحماية مفعّلاً أولاً.",
      next: "يعيّنه مشرفان من «التواصل»، ثم عد إلى هذه الخطوة.",
    },
    fund_allocations_exist: {
      what: pluralOf(
        {
          one: "في سجلّ الدعم تخصيصٌ واحد لدفعات هذه الجهة منذ شهر البداية.",
          two: "في سجلّ الدعم تخصيصان لدفعات هذه الجهة منذ شهر البداية.",
          few: "في سجلّ الدعم {0} تخصيصات لدفعات هذه الجهة منذ شهر البداية.",
          many: "في سجلّ الدعم {0} تخصيصاً لدفعات هذه الجهة منذ شهر البداية.",
          other: "في سجلّ الدعم {0} تخصيص لدفعات هذه الجهة منذ شهر البداية.",
        },
        0,
        "ar",
      ),
      next: "ألغِ هذه التخصيصات أولاً، فلا يُحسب المال مرّتين.",
    },
    unsent_before_start: {
      what: pluralOf(
        {
          one: "بقيت دفعةٌ واحدة قبل شهر البداية الجديد لم تُرسل بعد.",
          two: "بقيت دفعتان قبل شهر البداية الجديد لم تُرسلا بعد.",
          few: "بقيت {0} دفعات قبل شهر البداية الجديد لم تُرسل بعد.",
          many: "بقيت {0} دفعةً قبل شهر البداية الجديد لم تُرسل بعد.",
          other: "بقيت {0} دفعة قبل شهر البداية الجديد لم تُرسل بعد.",
        },
        0,
        "ar",
      ),
      next: "أرسلها بالإعداد القائم أولاً، أو ارفض هذا الاقتراح واقترح شهراً يشملها.",
    },
    bad_file: {
      what: "تعذّرت قراءة الملفّ.",
      next: "نزّل الكشف من مزوّد الدفع من جديد واحفظه بصيغة CSV.",
    },
    bad_rows: {
      what: "الملفّ بلا صفوف، أو فيه أكثر من 500 صفّ.",
      next: "اقسم الكشف إلى ملفّات، كلٌّ منها 500 صفٍّ على الأكثر.",
    },
    bad_columns: {
      what: "أعمدة الملفّ غير الأعمدة السبعة المطلوبة.",
      next: "نزّل النموذج الفارغ، وانسخ إليه الأعمدة نفسها بأسمائها، بلا اسم كافلٍ ولا بريده.",
    },
    too_large: { what: "الملفّ أكبر من 256 كيلوبايت.", next: "اقسمه إلى ملفّين أو أكثر." },
    bank_evidence: {
      what: "هذا الإثبات من تحويلٍ بنكيّ طابقه مشرفان.",
      next: "يُصحَّح من مطابقة التحويل البنكي نفسها، لا من هنا.",
    },
    in_batch: {
      what: "هذا الإثبات داخل تحويلٍ قائم.",
      next: "ألغِ ذلك التحويل إن لم يُعتمد بعد، ثم ألغِ الإثبات.",
    },
    moved_in_batch: {
      what: "بعض هذه الأشهر داخل تحويلٍ قائم.",
      next: "ألغِ ذلك التحويل إن لم يُعتمد بعد، ثم أجب من جديد.",
    },
    transfer_not_configured: {
      what: "لا إعداد تحويلٍ فعّالاً لهذه الجهة.",
      next: "يقترحه مشرفٌ ويفعّله آخر من «إعداد التحويل».",
    },
    org_not_approved: {
      what: "هذه الجهة ليست معتمدةً الآن، فلا يُرسل إليها مالٌ جديد.",
      next: "راجع اعتمادها في «الجهات». ما وصلها من قبل يُسلَّم ويُؤكَّد كالمعتاد.",
    },
    settings_changed: {
      what: "تغيّر إعداد التحويل بعد أن جُهّز.",
      next: "ألغِ هذا التحويل وجهّزه من جديد بالإعداد القائم.",
    },
    bad_currency: {
      what: "العملة غير صالحة.",
      next: (h) =>
        h.currency
          ? `سُجّل ما وصل بـ${h.currency}. حدّثوا الصفحة، ثم اكتبوا التسليم بها.`
          : "اختر عملةً من القائمة.",
    },
    bad_month: { what: "الشهر غير صالح.", next: "اختر هذا الشهر أو شهراً قبله." },
    batch_open: {
      what: "لهذه الجهة تحويلٌ مفتوح بالعملة نفسها.",
      next: "أكمله أو ألغِه قبل أن تجهّز غيره.",
    },
    nothing_ready: {
      what: "لا دفعة جاهزة للتحويل الآن.",
      next: "ارفع كشف مزوّد الدفع الأحدث، ثم جهّز التحويل.",
    },
    too_many: {
      what: (n) => `عدد الدفعات الجاهزة ${n}، والتحويل الواحد 500 على الأكثر.`,
      next: "اختر شهراً أقدم، فتُرسل الأقدم أولاً.",
    },
    bad_state: {
      what: "تغيّرت حالة هذا التحويل قبل أن تصل خطوتك.",
      next: "حدّثنا الشاشة. راجع الخطوة الحالية ثم أكمل.",
    },
    stale_view: {
      what: "تغيّر ما على الشاشة بعد أن فتحتها، فلم يُسجَّل شيء.",
      next: "حدّثناها. راجع الأرقام ثم أكمل.",
    },
    line_changed: {
      what: pluralOf(
        {
          one: "تغيّرت دفعةٌ واحدة بعد الإرسال، فلم يُعتمد التحويل.",
          two: "تغيّرت دفعتان بعد الإرسال، فلم يُعتمد التحويل.",
          few: "تغيّرت {0} دفعات بعد الإرسال، فلم يُعتمد التحويل.",
          many: "تغيّرت {0} دفعةً بعد الإرسال، فلم يُعتمد التحويل.",
          other: "تغيّرت {0} دفعة بعد الإرسال، فلم يُعتمد التحويل.",
        },
        0,
        "ar",
      ),
      next: "أعد القائمة إلى من جهّزها ليحدّثها، ولا تحوّل من البنك الآن.",
    },
    bad_bank_ref: {
      what: "رقم التحويل في البنك ناقص.",
      next: "انسخه كما هو من إشعار البنك.",
    },
    bank_ref_used: {
      what: "رقم التحويل هذا مسجّلٌ من قبل.",
      next: "راجع إشعار البنك. لكلّ تحويلٍ رقمه وحده.",
    },
    bad_date: {
      what: "التاريخ غير مقبول.",
      next: (h) =>
        h.from
          ? `اكتبوا يوماً بين ${h.from}، يوم أُرسل المال، وهذا اليوم.`
          : "لا يكون بعد اليوم، ولا قبل الخطوة السابقة.",
    },
    bad_amount: {
      what: "المبلغ غير مقبول.",
      next: (h) =>
        h.write
          ? `ما استلمته الأسرة يُكتب بخانتين: اكتبوا ${h.write}، ويبقى الكسر في هذا التحويل.`
          : h.most
            ? `لا يصل أكثر ممّا أُرسل، فاكتبوا ${h.most} على الأكثر. وما زدتموه من عندكم لا يُكتب.`
            : "اكتبه رقماً بخانتين على الأكثر، ولا يزيد على ما أُرسل.",
    },
    amount_mismatch: {
      what: (_n, bank, total) => `المبلغ في إشعار البنك ${bank} ومجموع التحويل ${total}.`,
      next: "راجع الإشعار. لا يُسجَّل التحويل حتى يتساويا، ولم يُحفظ شيء.",
    },
    bad_reason: { what: "سبب الحجز غير معروف.", next: "اختر سبباً من القائمة." },
    already_held: {
      what: "محجوزٌ من قبل بقرارٍ قائم.",
      next: "راجع «المحجوز بقرار». يُرفع الأوّل قبل أن يُكتب غيره.",
    },
    locked: {
      what: "سُجّل تسليمٌ من هذا المبلغ، فلا تتغيّر عملته.",
      next: (h) =>
        `اكتبوا ما وصل ${h.currency ? `بـ${h.currency}` : "بعملته الأولى"}. وإن كانت هي الخطأ فاسحبوا أولاً ما سُجّل من تسليم، ثم صحّحوها.`,
    },
    received_first: {
      what: "لم يُسجَّل وصول المبلغ إلى حسابكم بعد.",
      next: "سجّلوا ما وصل أولاً، ثم سلّموا الأسر.",
    },
    bad_problem: { what: "لم يُحدَّد سبب تعذّر التسليم.", next: "اختاروا سبباً من القائمة." },
    over_received: {
      what: "هذا أكثر ممّا بقي ممّا وصل حسابكم.",
      next: (h) =>
        h.left
          ? `اكتبوا ${h.left} على الأكثر. وإن وصلكم مالٌ أكثر فصحّحوا ما وصل أولاً. وما زدتموه من عندكم لا يُكتب.`
          : "راجعوا المبلغ المكتوب لهذا الطفل، ثم مبالغ من قبله.",
    },
    below_handed: {
      what: "هذا أقلّ ممّا سُجّل خروجه من حسابكم.",
      next: (h) =>
        `${h.least ? `سُجّل ${h.least} بين ما سُلّم وما عاد، فاكتبوه أو أكثر منه.` : "راجعوا ما سُجّل من تسليم."} وإن سُجّل تسليمٌ خطأً فصحّحوه أو اسحبوه أولاً.`,
    },
    batch_closed: {
      what: "اكتمل هذا التحويل، فلا يُصحَّح ما وصل فيه.",
      next: "إن وصلكم منه مالٌ بعد ذلك فسجّلوه من «وصل من هذا التحويل مالٌ آخر؟» تحته.",
    },
    slip_type: {
      what: "نوع الملفّ غير مقبول.",
      next: "صوّروا الإيصال بالكاميرا، أو ارفعوا صورةً أو ملفّ PDF.",
    },
    slip_size: { what: "الملفّ أكبر من 10 ميغابايت.", next: "صوّروا الإيصال من جديد بحجمٍ أصغر." },
    slip_missing: {
      what: "لا صورة إيصالٍ محفوظة لهذا الطفل.",
      next: "تُصوَّر من جديد من شاشة الجهة الميدانية ثم يُسجَّل التسليم.",
    },
    slip_reused: {
      what: "صورة الإيصال هذه مسجّلةٌ لطفلٍ آخر.",
      next: "لكلّ طفلٍ إيصاله. صوّروا إيصال هذا الطفل وحده.",
    },
    slip_same: {
      what: "هذه صورة التسجيل السابق نفسها.",
      next: "تغيّر المبلغ أو اليوم، فصوّروا إيصالاً جديداً يحمله.",
    },
    upload_failed: {
      what: "لم تصل صورة الإيصال كاملة.",
      next: "تأكّدوا من الاتصال وأعيدوا الحفظ. ما كتبتموه باقٍ في مكانه.",
    },
    slip_deleted: {
      what: "حُذفت صورة هذا الإيصال بعد انتهاء مدّة حفظها.",
      next: "يبقى سجلّ التسليم والتأكيد كما هو.",
    },
    slip_changed: {
      what: "تغيّر ملفّ الإيصال بعد تسجيله.",
      next: "اطلب من الجهة تصويره وتسجيله من جديد، ولا تؤكّد هذا الملفّ.",
    },
    slip_not_opened: {
      what: "لم تفتح إيصال هذا الطفل بعد آخر تسجيل.",
      next: "افتحه واقرأ المبلغ والتوقيع، ثم أعد هذه الخطوة.",
    },
    handover_missing: {
      what: "لم تسجّل الجهة التسليم بعد.",
      next: "انتظر تسجيلها، أو تواصل معها.",
    },
    short_handover: {
      what: (_n, handed, due) => `سُلّم ${handed} والمستحقّ ${due}.`,
      next: "اطلب من الجهة تسليم الباقي وتسجيله بإيصاله، ثم أكّد.",
    },
    received_unverified: {
      what: "المبلغ الذي وصل الجهة لم يُقبل بعد، فلا يُعرف نصيب كلّ أسرة.",
      next: "يقبله مشرفٌ لم يشارك في هذا التحويل بعد أن يرى إشعار البنك، ثم أعد هذه الخطوة.",
    },
    share_empty: {
      what: "لم يصل من نصيب هذه الأسرة شيء، فلا شيء تنتظره.",
      next: "يقترح المعتمِد تسجيل النقص، ويقرّه شخصٌ آخر.",
    },
    return_pending: {
      what: "في هذا التحويل مالٌ قيل إنه عاد، ولم يُحسم بعد.",
      next: "يؤكّده أو يرفضه من يؤكّد الوصول في الإدارة، ثم تُكمَل هذه الخطوة.",
    },
    handover_marked: {
      what: "سجّلت الجهة أن المبلغ سُلّم لهذا الطفل.",
      next: "إن كان التسجيل خطأً فاطلب من الجهة تصحيحه أولاً.",
    },
    problem_missing: {
      what: "لم تقل الجهة إن التسليم تعذّر.",
      next: "اطلب منها أن تسجّل السبب في شاشتها أولاً.",
    },
    rows_open: {
      what: pluralOf(
        {
          one: "بقي تسليمٌ واحد لم يُحسم.",
          two: "بقي تسليمان لم يُحسما.",
          few: "بقيت {0} تسليمات لم تُحسم.",
          many: "بقي {0} تسليماً لم يُحسم.",
          other: "بقي {0} تسليم لم يُحسم.",
        },
        0,
        "ar",
      ),
      next: "أكمل هذه الصفوف أولاً، ثم سجّل ما بقي من المبلغ.",
    },
    nothing_left: {
      what: "لا باقي في حساب هذا التحويل.",
      next: "إن وصل الجهةَ أقلّ ممّا أُرسل فقبول المبلغ الواصل هو ما يحسمه، لا هذه الخطوة.",
    },
    gap_changed: {
      what: "تغيّر النقص بعد أن اقتُرح هذا المبلغ.",
      next: "ارفض هذا الاقتراح. ثم يقترحه المعتمِد من جديد بمبلغه اليوم، أو تعيد الجهة ما بقي عندها.",
    },
    nothing_recorded: {
      what: "لا تحويل مسجَّلاً لهذا الطلب، أو أكّده مديرٌ ثانٍ.",
      next: "حدّث الصفحة لترى أين صار.",
    },
    money_recorded: {
      what: "لهذا الطلب تحويلٌ مسجَّل.",
      next: "يؤكّده مديرٌ ثانٍ، أو يُسحب التسجيل أوّلاً إن كان لغير صاحبه.",
    },
    not_pending: {
      what: "لم يعد هذا الطلب ينتظر دفعاً.",
      next: "حدّث الصفحة لترى أين صار.",
    },
    page_open: {
      what: "صفحة الدفع بالبطاقة لهذا الطلب ما زالت مفتوحة، وقد يكون صاحبه يدفع الآن.",
      next: "تُغلق خلال يومٍ من فتحها. عد بعدها.",
    },
    failed: { what: "تعذّر الإجراء، ولم يُحفظ شيء.", next: "أعد المحاولة. ما كتبته باقٍ." },
  },
  hold: {
    refunded: "رُدّت إلى صاحبها",
    disputed: "عليها نزاعٌ في البنك",
    review: "قيد المراجعة",
    amount: "المبلغ قيد المراجعة",
    family: "تعذّر الوصول إلى الأسرة",
    safeguarding: "حماية الطفل",
    refund_due: "وُعد صاحبها بردّها",
    child_frozen: "ملفّ الطفل مجمّد",
    child_left: "غادر الطفل الجهة",
    in_fund: "صُرفت كلّها من سجلّ الدعم",
    part_in_fund: "صُرف بعضها من سجلّ الدعم، أو عليها صرفٌ لم يُعتمد بعد",
    org_not_approved: "جهة الطفل ليست معتمدةً الآن",
    before_start: "لشهرٍ قبل بداية إعداد التحويل",
    moved_unsettled: "دُفعت قبل انتقال الطفل، ولم يُقل أسُوّيت أم تُرسل",
    return_short: "عادت ناقصةً ولم يُحسم ما ينقصها",
    not_settled: "لم يصل مالها من مزوّد الدفع بعد",
    nothing_left: "لا يبقى منها شيء بعد الردّ والرسوم",
    no_setting: "لا إعداد تحويلٍ لجهتها",
  },
  row: {
    created: { what: "صالح", next: "" },
    duplicate: { what: "مسجّلٌ من قبل بالأرقام نفسها", next: "لا يلزم شيء." },
    already_settled: {
      what: "مسجّلٌ من قبل بأرقامٍ مختلفة",
      next: "إن كان الكشف الجديد هو الصحيح فألغِ الإثبات القديم، ثم ارفع الملفّ من جديد.",
    },
    bad_ref: { what: "مرجع الدفعة غير صالح", next: "انسخه من مزوّد الدفع كما هو." },
    source_unknown: {
      what: "لا دفعة كفالةٍ بهذا المرجع في دولك",
      next: "قد تكون دعماً عامّاً أو دولةً أخرى. راجع المرجع.",
    },
    source_ambiguous: {
      what: "المرجع يطابق أكثر من دفعة",
      next: "استعمل رقم العملية من مزوّد الدفع.",
    },
    source_not_paid: { what: "الدفعة لم تكتمل عندنا", next: "راجعها في «الدفعات» قبل تسجيلها." },
    manual_payment: { what: "تحويلٌ بنكيّ لا بطاقة", next: "إثباته من مطابقة البنك، لا من هنا." },
    person_is_org: {
      what: "دفعةٌ لطفلٍ في جهةٍ أنت صاحب حسابها",
      next: "يرفع هذا الصفّ شخصٌ لا صلة له بالجهة.",
    },
    currency_mismatch: { what: "العملة غير عملة الدفعة", next: "صحّح عمود currency." },
    bad_amount: {
      what: "أحد المبالغ غير مقروء",
      next: "أرقامٌ لاتينية بخانتين على الأكثر، بلا فواصل ولا رموز.",
    },
    gross_mismatch: { what: "المبلغ غير ما دفعه الكافل", next: "راجع عمود gross مع الدفعة." },
    bad_sum: { what: "المبلغ ناقص الرسوم لا يساوي الصافي", next: "راجع gross وfee وnet." },
    bad_date: {
      what: "تاريخ الإيداع غير مقبول",
      next: "اكتبه سنة ثم شهر ثم يوم مثل 2026-12-05، بعد يوم الدفع لا بعد اليوم.",
    },
    bad_payout_ref: { what: "مرجع الإيداع ناقص", next: "انسخ رقم الإيداع من مزوّد الدفع." },
    bad_row: { what: "عدد الخلايا غير عدد الأعمدة", next: "راجع الفواصل في هذا الصفّ." },
  },
};

const en: Codes = {
  account: "Open my account",
  errors: {
    mfa_required: {
      what: "This step needs two factor sign in.",
      next: "Turn on two factor sign in from your account, or enter its code, then come back.",
    },
    not_authorised: {
      what: "You do not have access to this step.",
      next: "Ask one of the administrators for it.",
    },
    not_found: {
      what: "There is no transfer here for you.",
      next: "Refresh the page. If it stays the same, ask the administration about your role in this country.",
    },
    not_named: {
      what: "You are not one of the people named for this step.",
      next: "One of the people named in the transfer settings does it. Two admins can change the names.",
    },
    same_person: {
      what: "You took part in an earlier step of this transfer.",
      next: "Someone who took no part completes this one. The split protects the money, and you. If nobody else is named for it, such as an approver who asked for the money back before it is sent again, the way out is new settings with a second name for the step. Then cancel this transfer before it leaves and prepare it again.",
    },
    same_admin: {
      what: "You proposed these settings.",
      next: "Another admin activates or refuses them.",
    },
    person_is_org: {
      what: "The owner of the field organization's account takes no step in its money.",
      next: "Someone with no link to the organization that receives the money does this.",
    },
    other_approver: {
      what: "Another admin authorised this transfer.",
      next: "The person who authorised it records it after making the bank transfer.",
    },
    officer_only: {
      what: "A safeguarding officer lifts this hold.",
      next: "Reach them through the safeguarding queue in Communications.",
    },
    refund_recorded: {
      what: "A bank refund of this amount to its owner was recorded, so the hold stays.",
      next: "Another admin confirms the refund in the decision inbox, or says it never left. The month can then be decided again.",
    },
    refund_told: {
      what: "The owner of this payment was told it goes back to them, so its hold is not lifted alone.",
      next: "Ask for the month to be decided again from its button under Held. An admin other than the one who promised the refund answers in the decision inbox. The sponsor gets one line if the decision changes.",
    },
    already_asked: {
      what: "This month was already asked about again, and the answer is still waiting.",
      next: "An admin other than the one who promised the refund answers it in the decision inbox.",
    },
    refund_only: {
      what: "The owner of this amount was told it goes back to them, and returning it is its only way.",
      next: "Return it from its refund item in the decision inbox. Its hold ends by itself once it is returned.",
    },
    refund_disputed: {
      what: "The owner of this payment disputed the charge with their bank, so nothing is decided about it now.",
      next: "Wait for the bank's answer. If we win the dispute, record it in its item in the decision inbox, and the payment returns to what was decided for it.",
    },
    not_officer: {
      what: "The child safeguarding reason is for the safeguarding officer only.",
      next: "Choose Under review with a general note, and tell the safeguarding officer.",
    },
    reason_required: {
      what: "The reason is missing or too short.",
      next: "Write one clear sentence for whoever reviews this later.",
    },
    note_required: {
      what: "The note is missing or too short.",
      next: "Write a sentence that is enough for whoever lifts the hold.",
    },
    bad_country: {
      what: "This country is not one of the core countries.",
      next: "Choose a country from the list.",
    },
    bad_org: {
      what: "The organization is not approved in this country, or has no account yet.",
      next: "Approve it under Organizations first, then come back.",
    },
    bad_policy: { what: "No fee policy was chosen.", next: "Choose who bears the payment fee." },
    bad_account: {
      what: "The bank account reference is not valid.",
      next: "Write the beneficiary name and the last four digits, not the full account number.",
    },
    bad_start_month: {
      what: "The start month is not valid.",
      next: "Choose the first month whose payments count in a transfer.",
    },
    bad_days: {
      what: "The alert delay is between 7 and 90 days.",
      next: "Enter a number in that range.",
    },
    bad_people: {
      what: "Each step needs at least one person and at most five.",
      next: "Check the names in all three steps.",
    },
    people_unknown: {
      what: "You have not said that you know the named people.",
      next: "Make sure they are real and different people, then tick the box and activate the settings.",
    },
    role_mismatch: {
      what: "One of the named people does not have the role needed.",
      next: "The approver is an admin, the preparer is on the country team, and the confirmer is the country supervisor or an admin.",
    },
    person_without_mfa: {
      what: "One of the named people has no second factor.",
      next: "Ask them to turn it on from their account, then activate the settings.",
    },
    no_safeguarding_officer: {
      what: "An active safeguarding officer is needed first.",
      next: "Two admins appoint one under Communications. Then come back to this step.",
    },
    fund_allocations_exist: {
      what: pluralOf({
        one: "The fund ledger holds {0} allocation for this organization's payments from the start month on.",
        other:
          "The fund ledger holds {0} allocations for this organization's payments from the start month on.",
      }),
      next: "Void them first, or choose a later start month, so no money is counted twice.",
    },
    unsent_before_start: {
      what: pluralOf({
        one: "{0} payment from before the new start month has not been sent yet.",
        other: "{0} payments from before the new start month have not been sent yet.",
      }),
      next: "Send them with the current settings first, or refuse this proposal and propose a start month that includes them.",
    },
    bad_file: {
      what: "The file could not be read.",
      next: "Download the statement from the payment provider again and save it as CSV.",
    },
    bad_rows: {
      what: "The file has no rows, or more than 500.",
      next: "Split the statement into files of 500 rows at most.",
    },
    bad_columns: {
      what: "The columns are not the seven required columns.",
      next: "Download the empty template and copy the same columns into it, with no sponsor name or email.",
    },
    too_large: {
      what: "The file is larger than 256 KB.",
      next: "Split it into two files or more.",
    },
    bank_evidence: {
      what: "This proof comes from a bank transfer that two admins matched.",
      next: "Correct it from the bank matching itself, not from here.",
    },
    in_batch: {
      what: "This proof is inside a transfer that stands.",
      next: "Cancel that transfer if it is not authorised yet, then void the proof.",
    },
    moved_in_batch: {
      what: "Some of these months are inside a transfer that stands.",
      next: "Cancel that transfer if it is not authorised yet, then answer again.",
    },
    transfer_not_configured: {
      what: "This organization has no active transfer settings.",
      next: "One admin proposes them and another activates them, under Transfer settings.",
    },
    org_not_approved: {
      what: "This organization is not approved now, so no new money goes to it.",
      next: "Check its approval under Organizations. What reached it before is handed over and confirmed as usual.",
    },
    settings_changed: {
      what: "The transfer settings changed after this was prepared.",
      next: "Cancel this transfer and prepare it again with the current settings.",
    },
    bad_currency: {
      what: "The currency is not valid.",
      next: (h) =>
        h.currency
          ? `What arrived was recorded in ${h.currency}. Refresh the page, then record the handover in it.`
          : "Choose a currency from the list.",
    },
    bad_month: { what: "The month is not valid.", next: "Choose this month or an earlier one." },
    batch_open: {
      what: "This organization already has an open transfer in the same currency.",
      next: "Complete it or cancel it before you prepare another.",
    },
    nothing_ready: {
      what: "No payment is ready to send now.",
      next: "Upload the latest payment provider statement, then prepare the transfer.",
    },
    too_many: {
      what: (n) => `${n} payments are ready, and one transfer holds 500 at most.`,
      next: "Choose an earlier month, so the oldest go first.",
    },
    bad_state: {
      what: "This transfer moved on before your step arrived.",
      next: "We refreshed the screen. Check the current step, then continue.",
    },
    stale_view: {
      what: "What is on the screen changed after you opened it, so nothing was recorded.",
      next: "We refreshed it. Check the figures, then continue.",
    },
    line_changed: {
      what: pluralOf({
        one: "{0} payment changed after submission, so the transfer was not authorised.",
        other: "{0} payments changed after submission, so the transfer was not authorised.",
      }),
      next: "Return the list to the person who prepared it, and do not make the bank transfer now.",
    },
    bad_bank_ref: {
      what: "The bank reference is incomplete.",
      next: "Copy it exactly from the bank advice.",
    },
    bank_ref_used: {
      what: "This bank reference is already recorded.",
      next: "Check the bank advice. Each transfer has its own reference.",
    },
    bad_date: {
      what: "The date is not accepted.",
      next: (h) =>
        h.from
          ? `Enter a day between ${h.from}, when the money was sent, and today.`
          : "It cannot be after today, or before the previous step.",
    },
    bad_amount: {
      what: "The amount is not accepted.",
      next: (h) =>
        h.write
          ? `What a family received is written with two decimals: enter ${h.write}, and the fraction stays in this transfer.`
          : h.most
            ? `No more can arrive than was sent, so enter ${h.most} at most. What you added yourselves is not recorded.`
            : "Use a number with two decimals at most, and no more than what was sent.",
    },
    amount_mismatch: {
      what: (_n, bank, total) => `The bank advice says ${bank} and the transfer total is ${total}.`,
      next: "Check the advice. The transfer is not recorded until they match, and nothing was saved.",
    },
    bad_reason: { what: "Unknown hold reason.", next: "Choose a reason from the list." },
    already_held: {
      what: "It is already held by a standing decision.",
      next: "See Held by decision. Lift the first one before writing another.",
    },
    locked: {
      what: "A handover is recorded from this amount, so its currency does not change.",
      next: (h) =>
        `Enter what arrived in ${h.currency ?? "its first currency"}. If that currency is the mistake, withdraw the recorded handovers first, then correct it.`,
    },
    received_first: {
      what: "The amount has not been recorded as received in your account yet.",
      next: "Record what arrived first, then hand over to the families.",
    },
    bad_problem: {
      what: "No reason was chosen for the missed handover.",
      next: "Choose a reason from the list.",
    },
    over_received: {
      what: "This is more than what is left of the money that reached your account.",
      next: (h) =>
        h.left
          ? `Enter ${h.left} at most. If more money arrived, correct the arrived amount first. What you added yourselves is not recorded.`
          : "Check the amount for this child, then the amounts before it.",
    },
    below_handed: {
      what: "This is less than what is recorded as gone from your account.",
      next: (h) =>
        `${h.least ? `${h.least} is recorded as handed over or returned, so enter that or more.` : "Check the recorded handovers."} If a handover was recorded by mistake, correct or withdraw it first.`,
    },
    batch_closed: {
      what: "This transfer is complete, so its arrived amount is not corrected.",
      next: "If more of its money reached you later, record it under “Did more of this transfer arrive?” below it.",
    },
    slip_type: {
      what: "This file type is not accepted.",
      next: "Take a photo of the slip, or upload an image or a PDF.",
    },
    slip_size: {
      what: "The file is larger than 10 MB.",
      next: "Take the photo again at a smaller size.",
    },
    slip_missing: {
      what: "No slip photo is saved for this child.",
      next: "It is taken again from the field organization's screen, then the handover is recorded.",
    },
    slip_reused: {
      what: "This slip photo is already recorded for another child.",
      next: "Each child has their own slip. Take a photo of this child's slip only.",
    },
    slip_same: {
      what: "This is the same photo as the earlier record.",
      next: "The amount or the day changed, so take a photo of a new slip that carries it.",
    },
    upload_failed: {
      what: "The slip photo did not arrive in full.",
      next: "Check your connection and save again. What you typed is still there.",
    },
    slip_deleted: {
      what: "This slip photo was deleted when its retention period ended.",
      next: "The handover and confirmation records stay as they are.",
    },
    slip_changed: {
      what: "The slip file changed after it was recorded.",
      next: "Ask the organization to photograph and record it again. Do not confirm this file.",
    },
    slip_not_opened: {
      what: "You have not opened this child's slip since it was last recorded.",
      next: "Open it, read the amount and the signature, then repeat this step.",
    },
    handover_missing: {
      what: "The organization has not recorded the handover yet.",
      next: "Wait for their record, or contact them.",
    },
    short_handover: {
      what: (_n, handed, due) => `${handed} was handed over and ${due} is due.`,
      next: "Ask the organization to hand over the rest and record it with its slip. Then confirm.",
    },
    received_unverified: {
      what: "The amount that reached the organization is not accepted yet, so no family's share is known.",
      next: "An admin who took no part in this transfer accepts it after seeing the bank advice. Then repeat this step.",
    },
    share_empty: {
      what: "Nothing of this family's share arrived, so there is nothing to wait for.",
      next: "The approver proposes the shortfall, and another person agrees to it.",
    },
    return_pending: {
      what: "This transfer has returned money that nobody has settled yet.",
      next: "The person who confirms receipt in the administration confirms or refuses it. Then this step continues.",
    },
    handover_marked: {
      what: "The organization recorded that this child's amount was handed over.",
      next: "If that record is wrong, ask the organization to correct it first.",
    },
    problem_missing: {
      what: "The organization has not said that the handover failed.",
      next: "Ask them to record the reason on their screen first.",
    },
    rows_open: {
      what: pluralOf({
        one: "{0} handover is not settled yet.",
        other: "{0} handovers are not settled yet.",
      }),
      next: "Complete these rows first, then record what is left of the amount.",
    },
    nothing_left: {
      what: "Nothing is left in this transfer's account.",
      next: "If less reached the organization than was sent, accepting the arrived amount settles it, not this step.",
    },
    gap_changed: {
      what: "The missing amount changed after this proposal was made.",
      next: "Refuse this proposal. The approver then proposes it again at today's amount, or the organization returns what it still holds.",
    },
    nothing_recorded: {
      what: "No transfer is recorded for this request, or a second admin already confirmed it.",
      next: "Refresh the page to see where it stands now.",
    },
    money_recorded: {
      what: "A transfer is recorded for this request.",
      next: "A second admin confirms it, or withdraw the record first if it belongs to someone else.",
    },
    not_pending: {
      what: "This request is no longer waiting for a payment.",
      next: "Refresh the page to see where it stands now.",
    },
    page_open: {
      what: "The card payment page of this request is still open, and its sponsor may be paying.",
      next: "It closes within a day of being opened. Come back then.",
    },
    failed: {
      what: "That did not work, and nothing was saved.",
      next: "Try again. What you typed is still there.",
    },
  },
  hold: {
    refunded: "Refunded to the payer",
    disputed: "Disputed at the bank",
    review: "Under review",
    amount: "Amount being checked",
    family: "The family could not be reached",
    safeguarding: "Child safeguarding",
    refund_due: "A refund was promised",
    child_frozen: "The child's file is frozen",
    child_left: "The child has left the organization",
    in_fund: "Fully spent from the fund ledger",
    part_in_fund: "Partly spent from the fund ledger, or a spending draft is not approved yet",
    org_not_approved: "The child's organization is not approved now",
    before_start: "For a month before the transfer settings start",
    moved_unsettled:
      "Paid before the child moved, and nobody has said whether it was settled or is to be sent",
    return_short: "Came back short, and the missing part is not settled",
    not_settled: "The payment provider has not paid it out yet",
    nothing_left: "Nothing is left after the refund and fee",
    no_setting: "Its organization has no transfer settings",
  },
  row: {
    created: { what: "Valid", next: "" },
    duplicate: { what: "Already recorded with the same figures", next: "Nothing to do." },
    already_settled: {
      what: "Already recorded with different figures",
      next: "If the new statement is right, void the old proof and upload the file again.",
    },
    bad_ref: {
      what: "The payment reference is not valid",
      next: "Copy it from the payment provider as it is.",
    },
    source_unknown: {
      what: "No sponsorship payment has this reference in your countries",
      next: "It may be general support or another country. Check the reference.",
    },
    source_ambiguous: {
      what: "The reference matches more than one payment",
      next: "Use the transaction number from the payment provider.",
    },
    source_not_paid: {
      what: "The payment is not complete on our side",
      next: "Check it under Payments before you record it.",
    },
    manual_payment: {
      what: "A bank transfer, not a card payment",
      next: "Its proof comes from the bank matching, not from here.",
    },
    person_is_org: {
      what: "A payment for a child in an organization whose account you own",
      next: "Someone with no link to the organization uploads this row.",
    },
    currency_mismatch: {
      what: "Not the currency of the payment",
      next: "Correct the currency column.",
    },
    bad_amount: {
      what: "One of the amounts cannot be read",
      next: "Use plain digits with two decimals at most, with no separators or symbols.",
    },
    gross_mismatch: {
      what: "The amount is not what the sponsor paid",
      next: "Check the gross column against the payment.",
    },
    bad_sum: {
      what: "Gross minus fee does not equal net",
      next: "Check the gross, fee and net columns.",
    },
    bad_date: {
      what: "The settlement date is not accepted",
      next: "Write year, month, day, like 2026-12-05, after the payment day and not after today.",
    },
    bad_payout_ref: {
      what: "The payout reference is incomplete",
      next: "Copy the payout number from the payment provider.",
    },
    bad_row: {
      what: "The number of cells is not the number of columns",
      next: "Check the commas in this row.",
    },
  },
};

export const TRANSFER_CODES_COPY = defineCopy("components/admin/transfers/codes", { ar, en });

/** ما جاء مع الرفض من القاعدة، كما هو. */
export type RefusalMore = Record<string, string | number | null>;

/** جملتا الرفض جاهزتان للعرض. رمزٌ لا نعرفه يُقال «تعذّر الإجراء» ولا يُعرض رمزاً. */
export function refusalText(
  t: Codes,
  code: string,
  more: RefusalMore = {},
  money: (amount: number, currency: string) => string = (a, c) => `${a} ${c}`,
  day: (iso: string) => string = (d) => d,
): { what: string; next: string } {
  const hit =
    (Object.hasOwn(t.errors, code) ? t.errors[code as TransferCode] : null) ?? t.errors.failed;
  const cur = String(more["currency"] ?? "");
  const cash = (v: string | number | null | undefined) =>
    v === null || v === undefined || !cur ? "" : money(Number(v), cur);
  const what =
    typeof hit.what === "function"
      ? hit.what(
          Number(more["count"] ?? 0),
          cash(more["bank_amount"] ?? more["handed"]),
          cash(more["total"] ?? more["due"]),
        )
      : hit.what;
  if (typeof hit.next === "string") return { what, next: hit.next };
  const hint: Hint = {};
  for (const k of ["left", "least", "most", "write"] as const)
    if (more[k] !== undefined && more[k] !== null && cur) hint[k] = cash(more[k]);
  if (more["from"]) hint.from = day(String(more["from"]));
  if (cur) hint.currency = cur;
  return { what, next: hit.next(hint) };
}
