import { GIVING_COPY, GIVING_TRACKS, givingCopy } from "@/config/giving-tracks";
import { copyOf, defineCopy, type Locale } from "@/lib/locale";

/**
 * كلماتُ صفوف الصندوق بأنواعها: بنودُ المال (`parts`)، وغيرُها لكلّ نوعٍ كلماتُه وحدها (`rows`) فلا يتغيّر سببٌ أو اسمٌ كتبه
 * الناس بينها. العربية هي ما تكتبه `admin_decision_inbox` قطعةً قطعة، فبها تُعرف القطعة وتُقال بلغة قارئها؛
 * و`{0}` و`{1}` ما تحمله من مبلغٍ أو شهرٍ أو مرجع. أوّلُ قطعةٍ في كلّ نوعٍ مفتاحُها اسمه، والاختبار يقرأ نصّ القاعدة نفسه.
 */
export const MONEY_LINES = /* @__PURE__ */ defineCopy("components/admin/today/money-line", {
  ar: {
    payment: "دفعة",
    amounts: " و",
    months: "، ",
    parts: {
      child_exit: "خروج طفل",
      child_exit_graduated: "تخرّج",
      child_exit_aged_out: "بلغ سنّ الخروج",
      child_exit_returned: "عاد إلى أسرته",
      child_exit_transferred: "انتقل إلى جهةٍ أخرى",
      child_exit_deceased: "وفاة",
      child_exit_other: "سببٌ آخر",
      child_exit_count: "أُنهيت {0} كفالة",
      child_exit_check: "تحقّق من إيقاف التحصيل",
      child_exit_unsent: "دُفع ولم يُرسل {0}",
      child_exit_unsaid: "دُفع قبل انتقال الطفل ولم يُقل أسُوّي {0}",
      charge_after_end: "تحصيلٌ بعد انتهاء الكفالة",
      charge_after_end_do: "يُردّ للكافل",
      currency_mismatch: "تحصيلٌ بعملةٍ مخالفة",
      amount_mismatch: "مبلغٌ غير المتّفق عليه",
      mismatch_of: "{0} بدل {1}",
      refund_unmatched: "ردٌّ لا يطابق دفعة",
      refund_unmatched_full: "كامل",
      dispute_unmatched: "منازعةٌ لا تطابق دفعة",
      payment_disputed: "منازعةٌ على دفعة",
      payment_disputed_since: "دفع صاحبها بعدها، فلم تُنهها المنازعة؛ إن كسبناها فسجّل ذلك",
      payment_disputed_ended: "أُنهيت الكفالة وأُوقف التحصيل؛ إن كسبناها فسجّل ذلك",
      payment_refunded: "رُدّت دفعةٌ كاملة",
      payment_refunded_do: "قرّر إبقاء الكفالة أو إنهاءها",
      second_subscription: "اشتراكٌ ثانٍ يخصم للكفالة نفسها",
      second_subscription_do: "ألغِه وحده من لوحة المزوّد",
      refund_due: "مبلغ يجب رده عند مزوّد الدفع",
      refund_due_bank: "مبلغ يجب رده بتحويل بنكي",
      refund_due_recorded: "رد بتحويل بنكي ينتظر تأكيد مديرٍ آخر",
      charge_held_month: "كفالة محتجزة منذ أكثر من شهر",
      charge_held_month_do: "انتظر، أو رُدّ ما لم يُرسل وأنهِها",
      charge_held_month_again: "وُعد بردّه وأُعيد السؤال",
      charge_held_month_other: "يُجيب غيرُ من وعد",
      charge_held_month_left: "غادر الطفل ولم يُرسل ما دُفع له",
      charge_held_month_ended: "انتهت الكفالة ولم يُرسل ما دُفع فيها",
      charge_held_month_over: "رُدّه إلى صاحبه، أو انتظر بسبب",
      charge_held_month_unsaid: "قل أوّلاً أسُوّي ما دُفع قبل انتقال الطفل: {0}",
      refund_twice: "خرج المبلغ مرّتين: من مزوّد الدفع وبتحويل بنكي",
      refund_twice_disputed: "خرج المبلغ مرّتين: بمنازعةٍ وبتحويل بنكي",
      guest_extra_charge: "خصمٌ زائد على بطاقة من دفع بلا حساب",
      guest_extra_charge_receipt: "إيصاله {0}",
      guest_extra_charge_do: "رُدّ هذه الدفعة وحدها من لوحة المزوّد",
      event_unapplied: "خبرٌ من مزوّد الدفع لم يُقيَّد عندنا",
      event_unapplied_succeeded: "دفعة {0}",
      event_unapplied_charged: "خصم شهري {0}",
      event_unapplied_refunded: "ردّ {0}",
      event_unapplied_disputed: "منازعة {0}",
      event_unapplied_failed: "خصمٌ تعثّر {0}",
      event_unapplied_state: "حال اشتراك {0}",
      charge_stop_failed: "لم يتوقّف الخصم الشهري عند مزوّد الدفع",
      charge_stop_failed_do: "أوقفه من لوحته",
      charge_stop_failed_lifted: "لم يؤكّد مزوّد الدفع إيقاف الخصم الشهري، وقد زال سببه",
      charge_stop_failed_running: "تأكّد من لوحته أنه جارٍ",
      charge_stop_failed_paused: "تأكّد من لوحته أنه موقوف",
      charge_resume_failed: "لم يعد الخصم الشهري عند مزوّد الدفع",
      charge_resume_failed_do: "أعده من لوحته",
      provider_cancel_failed: "تعذّر إلغاء الاشتراك لدى المزوّد",
      provider_cancel_failed_do: "ألغِه من لوحته",
      transfer: "تحويل بنكي",
      transfer_reference: "مرجع {0}",
    } as Record<string, string>,
    rows: {
      orphan: { file: "ملف {0}" },
      org: {},
      orphan_edit: { edit: "تعديلٌ على ملفٍّ منشور" },
      access: { ask: "طلب اطّلاع" },
      circle_role: { role: "دورٌ في دائرة الطفل" },
      circle_role_renewal: {
        renewal: "تجديد دورٍ في دائرة الطفل",
        expired: "انقضى",
        expiring: "ينقضي قريباً",
      },
      donor: { donor: "جهة مانحة" },
      progress_report: { report: "تقرير جهة" },
      office_report: { office: "تقرير {0}" },
      unlock: { ask: "طلب فكّ" },
      discrepancy: { unknown: "اختلافٌ من المصدر", source: "اختلافٌ من {0}" },
    } as Record<string, Record<string, string>>,
  },
  en: {
    payment: "Payment",
    amounts: " and ",
    months: ", ",
    parts: {
      child_exit: "A child left the programme",
      child_exit_graduated: "graduated",
      child_exit_aged_out: "reached the leaving age",
      child_exit_returned: "returned to the family",
      child_exit_transferred: "moved to another organization",
      child_exit_deceased: "deceased",
      child_exit_other: "another reason",
      child_exit_count: "sponsorships ended: {0}",
      child_exit_check: "check that charging has stopped",
      child_exit_unsent: "paid and not sent: {0}",
      child_exit_unsaid:
        "paid before the child moved, and nobody has said whether it was settled: {0}",
      charge_after_end: "Charged after the sponsorship ended",
      charge_after_end_do: "refund it to the sponsor",
      currency_mismatch: "Charged in a different currency",
      amount_mismatch: "Not the agreed amount",
      mismatch_of: "{0} instead of {1}",
      refund_unmatched: "A refund that matches no payment",
      refund_unmatched_full: "in full",
      dispute_unmatched: "A dispute that matches no payment",
      payment_disputed: "A disputed payment",
      payment_disputed_since:
        "the sponsor paid after it, so it did not end the sponsorship. If we win it, record that",
      payment_disputed_ended:
        "the sponsorship ended and charging stopped. If we win it, record that",
      payment_refunded: "A payment was refunded in full",
      payment_refunded_do: "decide whether to keep the sponsorship or end it",
      second_subscription: "A second subscription charges for the same sponsorship",
      second_subscription_do: "cancel only this one on the provider's dashboard",
      refund_due: "An amount to refund at the payment provider",
      refund_due_bank: "An amount to refund by bank transfer",
      refund_due_recorded: "A refund by bank transfer waits for another admin to confirm it",
      charge_held_month: "A sponsorship held for more than a month",
      charge_held_month_do: "wait, or refund what was not sent and end it",
      charge_held_month_again: "A refund was promised and the question was asked again",
      charge_held_month_other: "someone other than the person who promised answers",
      charge_held_month_left: "The child left and what was paid was not sent",
      charge_held_month_ended: "The sponsorship ended and what was paid in it was not sent",
      charge_held_month_over: "refund it to the sponsor, or wait with a reason",
      charge_held_month_unsaid:
        "first say whether what was paid before the child moved was settled: {0}",
      refund_twice: "The amount left twice: from the payment provider and by bank transfer",
      refund_twice_disputed: "The amount left twice: through a dispute and by bank transfer",
      guest_extra_charge: "An extra charge on the card of someone who paid without an account",
      guest_extra_charge_receipt: "receipt {0}",
      guest_extra_charge_do: "refund only this payment on the provider's dashboard",
      event_unapplied: "News from the payment provider was not recorded here",
      event_unapplied_succeeded: "payment {0}",
      event_unapplied_charged: "monthly charge {0}",
      event_unapplied_refunded: "refund {0}",
      event_unapplied_disputed: "dispute {0}",
      event_unapplied_failed: "failed charge {0}",
      event_unapplied_state: "subscription state {0}",
      charge_stop_failed: "The monthly charge did not stop at the payment provider",
      charge_stop_failed_do: "stop it on the provider's dashboard",
      charge_stop_failed_lifted:
        "The payment provider did not confirm that the monthly charge stopped, and the reason for stopping it is gone",
      charge_stop_failed_running: "check on the provider's dashboard that it is running",
      charge_stop_failed_paused: "check on the provider's dashboard that it is stopped",
      charge_resume_failed: "The monthly charge did not come back at the payment provider",
      charge_resume_failed_do: "bring it back on the provider's dashboard",
      provider_cancel_failed: "The subscription could not be cancelled at the provider",
      provider_cancel_failed_do: "cancel it on the provider's dashboard",
      transfer: "Bank transfer",
      transfer_reference: "reference {0}",
    } as Record<string, string>,
    rows: {
      orphan: { file: "File {0}" },
      org: {},
      orphan_edit: { edit: "Edit to a published file" },
      access: { ask: "Access request" },
      circle_role: { role: "Role in the child's circle" },
      circle_role_renewal: {
        renewal: "Renewal of a role in the child's circle",
        expired: "expired",
        expiring: "expires soon",
      },
      donor: { donor: "Donor entity" },
      progress_report: { report: "Organization report" },
      office_report: { office: "Report from {0}" },
      unlock: { ask: "Unlock request" },
      discrepancy: {
        unknown: "The source differs from the record",
        source: "Source that differs: {0}",
      },
    } as Record<string, Record<string, string>>,
  },
});

/** القطعة كما تُكتب، وموضعُ ما تحمله فيها. ما بعد كلمةٍ قد لا يأتي: «دفعة» بلا مبلغ. */
const shapesOf = (parts: Record<string, string>) =>
  Object.entries(parts).map(
    ([key, text]) =>
      [
        key,
        new RegExp(`^${text.replace(/ ?\{\d\}/g, (x) => (x[0] === " " ? "(?: (.+))?" : "(.+)"))}$`),
      ] as const,
  );
const shapes = /* @__PURE__ */ shapesOf(MONEY_LINES.ar.parts);
const rowShapes = /* @__PURE__ */ Object.fromEntries(
  Object.entries(MONEY_LINES.ar.rows).map(([kind, parts]) => [kind, shapesOf(parts)]),
);

/** بندُ مالٍ لا طفل له: عنوانه من كلام القاعدة («دفعة»، أو اسمُ نوع العطاء)، فيُقال بلغة قارئه. */
export const moneyTitle = (title: string, locale: Locale) => {
  if (title === MONEY_LINES.ar.payment) return copyOf(MONEY_LINES, locale).payment;
  const track = GIVING_TRACKS.find((k) => GIVING_COPY.ar.tracks[k].name === title);
  return track ? givingCopy(locale).tracks[track].name : title;
};

/** قطعةٌ من سطر الصفّ بلغة قارئها. وما ليس من كلام القاعدة (مبلغٌ أو مرجعٌ أو ما كتبه الناس) كما هو. */
export function rowPart(kind: string, part: string, locale: Locale): string {
  const c = copyOf(MONEY_LINES, locale);
  const own = rowShapes[kind];
  const words = own ? c.rows[kind] : c.parts;
  const said = own
    ? part
    : part
        .replace(/(?<=[A-Z]{3}) و(?=\d)/g, () => c.amounts)
        .replace(/(?<=\d{4}-\d{2})، (?=\d{4}-\d{2})/g, () => c.months);
  for (const [key, shape] of own ?? shapes) {
    const m = shape.exec(said);
    if (m)
      return (words?.[key] ?? part).replace(/\{(\d)\}/g, (_, i: string) => m[+i + 1] ?? "").trim();
  }
  return said;
}
