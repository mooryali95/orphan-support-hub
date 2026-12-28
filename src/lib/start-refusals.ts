/**
 * ما يرفضه الخادم في بدء الدعم والكفالة والدفع والمطالبة: رمزٌ ثابت لكلّ سبب، وجملته بالعربية
 * والإنجليزية. الخادم يعيد الرمز مع النصّ العربي كما كان (`refuse`)، فيبقى تبويبٌ قديمٌ يعمل،
 * والورقة تعرض الجملة بلغة الزائر من الرمز (`refusalText`).
 *
 * الرمز عقدٌ بين نسختين: يُضاف إليه ولا يُعاد استعماله لمعنىً آخر.
 * المتصفّح لا يحمّل هذا الملف إلا حين يأتي رفض (`src/lib/refusal-text.ts`).
 */
import { formatDate } from "@/lib/format";
import { copyOf, defineCopy, type Locale } from "@/lib/locale";

const COPY = defineCopy("lib/start-refusals", {
  ar: {
    rate_limited: "محاولات كثيرة في وقت قصير. أعد المحاولة بعد قليل.",
    start_failed: "تعذّر بدء الدفع، حاول لاحقاً.",
    fx_changed: (amount: string, currency: string, asOf: string) =>
      `تغيّر سعر الصرف منذ عرضنا لك المقابل. صار المقابل ≈ ${amount} ${currency} (سعر ${asOf}). راجع المبلغ ثم اضغط الدفع من جديد.`,
    fx_expired:
      "لم يعد سعر الصرف الذي عرضناه لك صالحاً، فلا نعرض مقابلاً بعملة بلدك الآن. راجع المبلغ بعملة الخصم ثم اضغط الدفع من جديد.",

    // ورقة الدعم: دفع الضيف وصاحب الحساب
    method_unavailable:
      "طريقة الدفع هذه لم تعد متاحة لبلدك بهذا المبلغ والعملة. اختر طريقةً معروضة أو سجّل دعمك تعهّداً بحسابك.",
    on_hold: "التحصيل الإلكتروني موقوف مؤقتاً. يمكنك تسجيل دعمك تعهّداً بحسابك.",
    currency_refused: (currency: string) =>
      `الدفع الإلكتروني لا يقبل ${currency} بعد. اختر عملةً أخرى.`,
    guest_amount_cap: "المبلغ فوق حدّ الدفع بلا حساب لهذه العملة. للمبالغ الأكبر ادخل بحسابك.",
    country_not_open: "الدعم في هذه الدولة لم يُفتح بعد.",
    country_pledge_only:
      "الدفع لهذه الدولة لم يُفتح بعد. يمكنك تسجيل دعمك تعهّداً، ولا يُخصم منك شيء.",
    currency_not_payable: "هذه العملة غير متاحة لهذا الهدف. اختر عملةً أخرى.",
    target_not_found: "الهدف المختار غير متاح الآن.",
    guest_child_not_supported: "كفالة طفلٍ بعينه تحتاج حساباً الآن. يمكنك دعم هذا المكان مباشرة.",
    office_unavailable: "المكتب المختار لم يعد متاحاً. اختر مستوىً آخر.",

    // التعهّد
    pledge_sign_in: "سجّل الدخول لتسجيل دعمك.",
    pledge_office_gone: "سُجّل دعمك، لكنّ المكتب المختار لم يعد متاحاً، فبقي للدولة عامّة.",
    pledge_failed: "تعذّر تسجيل الدعم. حاول لاحقاً.",

    // كفالة طفلٍ شهرية بلا حساب
    no_recurring_route:
      "الكفالة الشهرية بلا حساب غير متاحة لبلدك الآن. يمكنك دعم بلد الطفل مرّةً واحدة، أو التسجيل لتكفله شهرياً.",
    child_on_hold: "التحصيل الإلكتروني موقوف مؤقتاً. يمكنك التسجيل لتكفل الطفل بحسابك.",
    child_taken: "لم يبق لكفالتك مكانٌ عند هذا الطفل. اختر طفلاً آخر.",
    // نقصت الحاجة أو أخذ غيرُه جزءاً منها، والمبلغ أكبر ممّا بقي
    request_too_big: (left: string, currency: string) =>
      `المتبقّي الآن من حاجة هذا الطفل ${left} ${currency} في الشهر، والمبلغ أكبر منه. اختر مبلغاً أقلّ.`,
    child_under_verification: "ملفّ هذا الطفل قيد التحقّق الآن، فلا يقبل كفالةً جديدة.",
    child_amount_cap: "للمبالغ الأكبر ادخل بحسابك.",
    child_amount_low: "اكتب مبلغاً شهرياً صحيحاً من 5 فأكثر.",
    child_currency: "هذه العملة غير متاحة لهذا الطفل. اختر عملةً أخرى.",
    child_country_not_open: "الكفالة في هذه الدولة لم تُفتح بعد.",
    child_not_found: "هذا الطفل غير متاحٍ للكفالة الآن.",
    // لا إعداد تحويلٍ فعّال لبلد الطفل وجهته (`transfer_support_open`): لا نقبض ما لا نرسله
    country_not_ready: "لم يُفتح التحصيل لهذا البلد بعد.",

    // مبلغ الكفالة الشهرية كما نشرته الإدارة لدولة الطفل (`sponsorship_amount_check`)
    amount_below:
      "مبلغ الكفالة الشهرية لهذا الطفل لا يقلّ عن المبلغ المعتمد لدولته. اختر المبلغ المعتمد أو أكثر.",
    amount_fixed:
      "مبلغ الكفالة الشهرية لهذا الطفل ثابتٌ اعتمدته الإدارة لدولته، فلا يُدفع أكثر منه ولا أقلّ.",
    amount_currency:
      "لم يُعتمد مبلغ الكفالة بهذه العملة لدولة هذا الطفل. اختر عملة المبلغ المعتمد.",

    // إنشاء الكفالة من صفحة الطفل
    file_unavailable: "الملفّ غير متاح للكفالة حالياً",
    file_under_verification:
      "هذا الملف قيد التحقق الآن، فلا يستقبل كفالةً جديدة حتى تكتمل مراجعته.",
    file_currency: (currency: string, own: string) =>
      `الدفع بعملة ${currency} غير متاح لهذا الملفّ الآن. اختر عملة الملفّ (${own}).`,
    whole_amount: "الكفالة الشهرية بمبلغٍ صحيح بلا كسور",
    over_the_gap: "المبلغ يتجاوز المتبقّي لهذا الملفّ",
    already_yours: "لك كفالةٌ أو طلبٌ لهذا الطفل. تجده في «أثري».",
    sponsorship_failed: "تعذّر تسجيل الكفالة، حاول لاحقاً",

    // دفع كفالةٍ قائمة
    sponsorship_not_found: "لا توجد كفالة بهذا المعرّف",
    sponsorship_ended: "هذه الكفالة منتهية",
    sponsorship_not_due: "هذه الكفالة لا تنتظر دفعاً",
    // كفالةٌ رُبطت بعد مهلتها: جملةٌ واحدة لكلّ ما يمنع متابعتها الآن
    late_not_now: (day: string) =>
      `لا يمكن إتمام المتابعة الآن. إن لم تُتابَع الكفالة قبل ${day} انتهت، وما دفعته محفوظ في سجلّك. أعد المحاولة لاحقاً أو راسلنا.`,
    sponsorship_amount_range: "مبلغ الكفالة خارج الحدود المسموح بها",
    method_not_offered:
      "طريقة الدفع التي اخترتها غير متاحة الآن لبلدك بهذا المبلغ والعملة. اختر طريقةً أخرى أو أعد المحاولة لاحقاً.",
    manual_other_currency: (currency: string, own: string) =>
      `هذه الكفالة سُجّلت للدفع بالبطاقة بعملة ${currency}، والدفع الإلكتروني غير متاح الآن. ألغِها وابدأ كفالةً بعملة الملفّ (${own}).`,
    collection_held: "التحصيل الإلكتروني موقوف مؤقتاً بانتظار اكتمال التحقّق من مزوّد الدفع.",
    sponsorship_currency: (currency: string) =>
      `الدفع الإلكتروني لا يقبل عملة هذه الكفالة (${currency}) بعد. يمكنك إكمالها بتحويلٍ بنكي.`,

    // المطالبة بدعمٍ دُفع بلا حساب (رموز القاعدة كما هي)
    invalid: "هذا الرابط غير صالح.",
    refunded: "رُدّ مبلغ هذا الدعم كاملاً، فلا شيء يُربط بحسابك. شكراً لك.",
    used: "رُبط هذا الدعم بحسابٍ من قبل.",
    expired: "انتهت صلاحية هذا الرابط.",
    locked: "أُقفل هذا الرابط بعد محاولاتٍ كثيرة. تواصل معنا.",
    not_paid: "لم يتأكّد الدفع بعد. أعد المحاولة بعد قليل.",
    email_mismatch: "هذا الدعم مسجّل ببريدٍ آخر. ادخل بالبريد الذي دفعت به.",
    email_unconfirmed: "أكّد بريدك أوّلاً ثم أعد المحاولة.",
    sign_in_required: "لهذا البريد حسابٌ على المنصّة. ادخل إليه أوّلاً ثم اربط دعمك.",
    bad_code: "الرمز غير صحيح أو انتهت صلاحيته.",
    send_failed: "تعذّر إرسال الرمز. حاول بعد قليل.",
    verify_unavailable: "تعذّر التحقّق من الرمز الآن. حاول بعد قليل؛ لم تُحسب عليك محاولة.",
    elevated_account:
      "حسابات الإدارة وفرق الدول لا تستقبل دعماً دُفع ببريدٍ آخر. ادخل بالبريد الذي دفعت به، أو بحساب داعمٍ منفصل.",
    same_email: "هذا الحساب ببريد الدفع نفسه، فاربط دعمك مباشرة.",
    account_limited: "بلغ هذا الحساب حدّ الربط ببريدٍ آخر اليوم. حاول غداً.",
    proof_required: "اطلب رمز التحقّق إلى بريد الدفع أوّلاً.",
    consent_required: "أكّد الموافقة على الربط أوّلاً.",
    bad_format: "الرمز ستّة أرقام.",
    mfa_required: "فعّلت التحقّق الثنائي لحسابك، فأكمله عند الدخول ثم أعد المحاولة.",
    claim_failed: "تعذّر الربط. حاول لاحقاً.",
  },
  en: {
    rate_limited: "Too many attempts in a short time. Try again in a little while.",
    start_failed: "The payment could not be started. Try again later.",
    fx_changed: (amount: string, currency: string, asOf: string) =>
      `The exchange rate has changed since we showed you the equivalent. It is now ≈ ${amount} ${currency} (rate of ${asOf}). Check the amount, then press pay again.`,
    fx_expired:
      "The exchange rate we showed you is no longer valid, so we show no equivalent in your country's currency now. Check the amount in the charge currency, then press pay again.",

    method_unavailable:
      "This payment method is no longer available for your country at this amount and currency. Choose a method shown here, or record your support as a pledge with your account.",
    on_hold:
      "Online collection is paused for now. You can record your support as a pledge with your account.",
    currency_refused: (currency: string) =>
      `Online payment does not take ${currency} yet. Choose another currency.`,
    guest_amount_cap:
      "This amount is over the limit for paying without an account in this currency. For larger amounts, sign in to your account.",
    country_not_open: "Support in this country has not opened yet.",
    country_pledge_only:
      "Payment for this country has not opened yet. You can record your support as a pledge, and nothing is charged.",
    currency_not_payable:
      "This currency is not available for this recipient. Choose another currency.",
    target_not_found: "The recipient you chose is not available right now.",
    guest_child_not_supported:
      "Sponsoring one specific child needs an account right now. You can support this place directly.",
    office_unavailable: "The office you chose is no longer available. Choose another level.",

    pledge_sign_in: "Sign in to record your support.",
    pledge_office_gone:
      "Your support is recorded, but the office you chose is no longer available, so it stays with the country as a whole.",
    pledge_failed: "Your support could not be recorded. Try again later.",

    no_recurring_route:
      "Monthly sponsorship without an account is not available for your country right now. You can support the child's country once, or sign up to sponsor the child monthly.",
    child_on_hold:
      "Online collection is paused for now. You can sign up to sponsor the child with your account.",
    child_taken:
      "There is no place left with this child for your sponsorship. Choose another child.",
    request_too_big: (left: string, currency: string) =>
      `What remains of this child's need now is ${left} ${currency} a month, and the amount is larger. Choose a smaller amount.`,
    child_under_verification:
      "This child's file is being verified now, so it takes no new sponsorship.",
    child_amount_cap: "For larger amounts, sign in to your account.",
    child_amount_low: "Enter a whole monthly amount of 5 or more.",
    child_currency: "This currency is not available for this child. Choose another currency.",
    child_country_not_open: "Sponsorship in this country has not opened yet.",
    child_not_found: "This child is not available for sponsorship right now.",
    country_not_ready: "Payments are not open for this country yet.",

    amount_below:
      "The monthly sponsorship of this child is no less than the amount approved for their country. Choose the approved amount or more.",
    amount_fixed:
      "The monthly sponsorship of this child is a fixed amount approved for their country, so no more and no less is paid.",
    amount_currency:
      "No sponsorship amount is approved in this currency for this child's country. Choose the currency of the approved amount.",

    file_unavailable: "This file is not open for sponsorship right now.",
    file_under_verification:
      "This file is being verified now, so it takes no new sponsorship until the review is complete.",
    file_currency: (currency: string, own: string) =>
      `Paying in ${currency} is not available for this file right now. Choose the file's currency (${own}).`,
    whole_amount: "A monthly sponsorship is a whole amount with no decimals.",
    over_the_gap: "The amount is more than what remains for this file.",
    already_yours:
      "You already have a sponsorship or a request for this child. Find it in “My impact”.",
    sponsorship_failed: "The sponsorship could not be recorded. Try again later.",

    sponsorship_not_found: "No sponsorship was found with this reference.",
    sponsorship_ended: "This sponsorship has ended.",
    sponsorship_not_due: "This sponsorship is not waiting for a payment.",
    late_not_now: (day: string) =>
      `The sponsorship cannot be continued right now. If it is not continued before ${day}, it ends, and what you paid is kept in your record. Try again later, or write to us.`,
    sponsorship_amount_range: "The sponsorship amount is outside the allowed limits.",
    method_not_offered:
      "The payment method you chose is not available right now for your country at this amount and currency. Choose another method, or try again later.",
    manual_other_currency: (currency: string, own: string) =>
      `This sponsorship was recorded for card payment in ${currency}, and online payment is not available right now. Cancel it and start one in the file's currency (${own}).`,
    collection_held: "Online collection is paused for now.",
    sponsorship_currency: (currency: string) =>
      `Online payment does not take this sponsorship's currency (${currency}) yet. You can complete it by bank transfer.`,

    invalid: "This link is not valid.",
    refunded:
      "This support was fully refunded, so there is nothing to link to your account. Thank you.",
    used: "This support was already linked to an account.",
    expired: "This link has expired.",
    locked: "This link was locked after many attempts. Contact us.",
    not_paid: "The payment is not confirmed yet. Try again in a little while.",
    email_mismatch:
      "This support is recorded under another email. Sign in with the email you paid with.",
    email_unconfirmed: "Confirm your email first, then try again.",
    sign_in_required:
      "This email has an account on the platform. Sign in to it first, then link your support.",
    bad_code: "The code is wrong or has expired.",
    send_failed: "The code could not be sent. Try again in a little while.",
    verify_unavailable:
      "The code could not be checked right now. Try again in a little while; this was not counted as an attempt.",
    elevated_account:
      "Admin and country team accounts do not take support paid with another email. Sign in with the email you paid with, or with a separate supporter account.",
    same_email: "This account has the same email you paid with, so link your support directly.",
    account_limited:
      "This account reached today's limit for linking support paid with another email. Try again tomorrow.",
    proof_required: "First ask for a code to the email you paid with.",
    consent_required: "First confirm that you agree to link this support.",
    bad_format: "The code is six digits.",
    mfa_required:
      "Your account uses two-factor sign in. Complete it when you sign in, then try again.",
    claim_failed: "The support could not be linked. Try again later.",
  },
});

type Words = (typeof COPY)["ar"];
export type RefusalCode = keyof Words;
/** ما يعيده الخادم مع `ok: false`: النصّ العربي، والرمز، وما يملأ مواضع الجملة. */
export type Refusal = { error: string; code: RefusalCode; args?: string[] };

const isCode = (code: string): code is RefusalCode => Object.hasOwn(COPY.ar, code);

/** يومٌ في الجملة («2027-02-08») يُكتب كما يكتبه قارئها. */
const spoken = (arg: string, locale: Locale) =>
  /^\d{4}-\d{2}-\d{2}$/.test(arg) ? formatDate(arg, locale) : arg;

function say(code: RefusalCode, args: readonly string[], locale: Locale): string {
  const w = copyOf(COPY, locale)[code] as string | ((...a: readonly string[]) => string);
  return typeof w === "function" ? w(...args.map((a) => spoken(a, locale))) : w;
}

export function refuse(code: RefusalCode, ...args: string[]): Refusal {
  return { error: say(code, args, "ar"), code, ...(args.length ? { args } : {}) };
}

/** النصّ العربي لرمزٍ من القاعدة، أو لبديله إن لم يُعرف. */
export function arabicOf(code: string, otherwise: RefusalCode): string {
  return refuse(isCode(code) ? code : otherwise).error;
}

/** جملة الرمز بلغة الزائر، أو null لرمزٍ لا تعرفه هذه النسخة. */
export function sentenceOf(
  code: string,
  args: readonly string[] | undefined,
  locale: Locale,
): string | null {
  return isCode(code) ? say(code, args ?? [], locale) : null;
}
