import { copyOf, defineCopy, type Locale } from "@/lib/locale";

/**
 * نصّ الإشعار بلغة قارئه.
 *
 * القاعدة تكتب عنوان الإشعار ونصّه بالعربية (`notify()`)، والمستلم قد اختار الإنجليزية.
 * فيُعرض له نصٌّ بلغته بحسب نوع الإشعار، في البريد (`drainOutbox`) وفي الجرس معاً. التفاصيل
 * الخاصّة بالملفّ تبقى خلف الرابط داخل المنصّة، فلا تُخمَّن ترجمتها ولا يصل نصٌّ عربي في غلافٍ
 * إنجليزي. وما كُتب أصلاً بغير العربية يبقى كما هو.
 *
 * والنوع وحده لا يكفي: «تعثّر الدفع» و«انتهت لأنه تعثّر» نوعٌ واحد. فيُبحث أوّلاً بـ`نوع:حدث`
 * (`entity`)، ثم بالنوع. و`{amount}` مبلغ النصّ العربي نفسه («50 $») كما كتبته القاعدة
 * (`notice_amount`)؛ وإن لم يُعثر عليه تُستعمل الجملة التي بلا مبلغ (`bare`).
 */
type Text = { title: string; body: string; bare?: string };

export const NOTIFICATION_TEXT_COPY = defineCopy("notifications/kinds", {
  ar: {
    kinds: {} as Record<string, Text>,
    other: { title: "إشعارٌ جديد", body: "افتح المنصّة لقراءة التفاصيل." },
  },
  en: {
    kinds: {
      welcome: {
        title: "Welcome aboard",
        body: "Your account is ready. Open the platform to choose who to support.",
      },
      orphan_approved: {
        title: "A file you uploaded was approved",
        body: "The admin team approved the file. Open it on the platform for details.",
      },
      orphan_rejected: {
        title: "A file you uploaded needs changes",
        body: "The admin team returned the file for correction. Open it to see what to change.",
      },
      organization_approved: {
        title: "Your organization was approved",
        body: "You can now add files and follow them on the platform.",
      },
      organization_rejected: {
        title: "Your organization request was not approved",
        body: "Open the platform to read the reason and what you can do next.",
      },
      sponsorship_started: {
        title: "Your sponsorship has started",
        body: "Thank you. Each payment is recorded in My impact, and its transfer and delivery show there once recorded.",
      },
      "sponsorship_started:sponsorship": {
        title: "Your sponsorship has started",
        body: "Your first payment arrived: {amount}. Its receipt is in My impact.",
        bare: "Your first payment arrived. Its receipt is in My impact.",
      },
      payment_succeeded: {
        title: "Payment received",
        body: "Your payment went through. Open the platform for the receipt.",
      },
      "payment_succeeded:sponsorship": {
        title: "Your monthly payment arrived",
        body: "{amount} arrived for your sponsorship. Its receipt is in My impact.",
        bare: "The payment for your sponsorship arrived. Its receipt is in My impact.",
      },
      "payment_succeeded:sponsorship_late_refund": {
        title: "A payment from before your sponsorship ended arrived, and we will return it",
        body: "{amount} was taken before your sponsorship ended, and nothing more will be charged. We will return it to you, and nothing is needed from you.",
        bare: "A payment was taken before your sponsorship ended, and nothing more will be charged. We will return it to you, and nothing is needed from you.",
      },
      payment_failed: {
        title: "A payment did not go through",
        body: "Your bank declined the charge. Open My impact to see what is needed.",
      },
      "payment_failed:sponsorship": {
        title: "This month's payment did not go through",
        body: "Your bank declined {amount}. Open My impact and update your card. The charge may also be tried again on its own.",
        bare: "Your bank declined the charge. Open My impact and update your card. The charge may also be tried again on its own.",
      },
      "payment_failed:sponsorship_unstarted": {
        title: "The payment for your sponsorship did not go through",
        body: "Your bank declined {amount}, and the sponsorship has not started yet. You can try again from My impact.",
        bare: "Your bank declined the charge, and the sponsorship has not started yet. You can try again from My impact.",
      },
      "payment_failed:sponsorship_ended": {
        title: "Your sponsorship stopped because the payment did not go through",
        body: "The charge failed several times, so the sponsorship has ended and nothing more will be charged. You can start again whenever you like.",
      },
      "other:sponsorship_provider_ended": {
        title: "Your sponsorship has ended",
        body: "Your subscription was cancelled on the payment page, so the sponsorship has ended and nothing more will be charged. You can start again whenever you like.",
      },
      "other:sponsorship_charge_mistake": {
        title: "Your card was charged by mistake",
        body: "{amount} was taken from your card for your sponsorship, and it should not have been. We will return it to you, and nothing is needed from you.",
        bare: "Your card was charged for your sponsorship, and it should not have been. We will return the money to you, and nothing is needed from you.",
      },
      "other:sponsorship_hold_refund": {
        title: "We will return what was not sent from your sponsorship",
        body: "Your sponsorship has ended and nothing more will be charged. What you paid and was not sent will be returned to you, and nothing is needed from you.",
      },
      "other:sponsorship_refund_changed": {
        title: "The decision changed about money we said we would return",
        body: "We said we would return what was not sent from your sponsorship. That decision changed: what has not been returned yet will not be returned, and it is for the child you sponsored, as you intended when you paid. Nothing is needed from you.",
      },
      "other:sponsorship_refund_waits": {
        title: "The decision changed about money we said we would return",
        body: "We said we would return what was not sent from your sponsorship. That decision changed: what has not been returned yet will not be returned for now, and it stays kept for your sponsorship. Nothing is needed from you.",
      },
      "other:transfer_moved": {
        title: "Some months wait for your answer before they are sent",
        body: "They were paid for children who then moved to another organization. They are not sent until an admin says if the first organization settled them by hand. You will find them under Transfers.",
      },
      "other:sponsorship_not_resumed": {
        title: "The child is no longer held for you",
        body: "The monthly sponsorship was not resumed in time, so the child is open to other sponsors again. The first month you paid stays as support for the child.",
      },
      report_published: {
        title: "A new impact report is published",
        body: "A report on a file you support is ready to read on the platform.",
      },
      report_rejected: {
        title: "A report was returned for correction",
        body: "Open the platform to see what needs changing.",
      },
      pledge_preparing: {
        title: "Your support is being prepared",
        body: "The office started preparing your in-kind or training support.",
      },
      pledge_delivered: {
        title: "Your support was delivered",
        body: "The office delivered your support and recorded a document for it. Open it on the platform.",
      },
    } as Record<string, Text>,
    other: { title: "New notice", body: "Open the platform to read the details." },
  },
});

const ARABIC = /[؀-ۿ]/;

/** «50 $» في النصّ العربي هو $50 في الإنجليزي، و«50 AED» يبقى كما هو. */
function amountIn(body: string): string | null {
  const m = /(\d+(?:\.\d{2})?) (\p{Sc}|[A-Z]{3})(?![A-Za-z])/u.exec(body);
  if (!m) return null;
  return m[2]!.length === 1 ? `${m[2]}${m[1]}` : `${m[1]} ${m[2]}`;
}

export function localizeNotification<
  N extends {
    kind: string;
    title: string;
    body?: string | null | undefined;
    entity?: string | null | undefined;
  },
>(n: N, locale: string): N {
  if (locale === "ar" || !ARABIC.test(`${n.title} ${n.body ?? ""}`)) return n;
  const c = copyOf(NOTIFICATION_TEXT_COPY, locale as Locale);
  const text: Text = c.kinds[`${n.kind}:${n.entity ?? ""}`] ?? c.kinds[n.kind] ?? c.other;
  const amount = amountIn(n.body ?? "");
  const body = amount ? text.body.replace("{amount}", () => amount) : (text.bare ?? text.body);
  return { ...n, title: text.title, body };
}
