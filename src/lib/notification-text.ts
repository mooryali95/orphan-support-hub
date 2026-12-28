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
 * و`{day}` اليوم الذي يسمّيه النصّ العربي («5 يناير 2027»، `notice_day`).
 * وما وصل خبرُه متأخّراً يسمّي النصّ العربي شهرَه («أكتوبر 2026»، `notice_month`): فيبقى ما بين `[ ]` في الجملة
 * بشهره، كي لا يقرأ أحدٌ قديماً كأنه وقع اليوم. وإلا حُذف.
 * وخبر التحويل يسمّي رقمه وسطره ومبلغين: `{batch}` و`{line}` و`{amount}` ثم `{second}`، كما في النصّ العربي.
 * و«لن يُخصم منك شيء» (`{promise}`) تُقال هنا حين يقولها النصّ العربي وحده: تسكت عنها القاعدة ما دام اشتراكٌ ثانٍ حيّاً
 * (`no_more_charges`).
 * و`{remains}` ما بقي من دفعةٍ رُدّ بعضُها كما قاله النصّ العربي (`guest_refund_rest`): قيد الردّ، أو دعمٌ قائم، أو لا شيء.
 * و`{road}` الطريق الذي خرج به الردّ كما قاله النصّ العربي (`refund_road`): من بنكنا، أو من المزوّد، أو من كليهما. ومكانه بعد
 * المبلغ الذي يصفه: بعد «ما زال 30 قيد الردّ» يقول إن الثلاثين أُرسلت.
 * وحدثان لكيانٍ واحد (رُدّت كلُّها، ورُدّ بعضُها) يُفرَّق بينهما بالعنوان العربي نفسه.
 */
type Text = { title: string; body: string; bare?: string };

export const NOTIFICATION_TEXT_COPY = defineCopy("notifications/kinds", {
  ar: {
    kinds: {} as Record<string, Text>,
    other: { title: "إشعارٌ جديد", body: "افتح المنصّة لقراءة التفاصيل." },
    promise: "، ولن يُخصم منك شيء بعدها",
    returning: " وما زال {amount} قيد الردّ إليك.",
    kept: " يبقى {amount} دعماً قائماً.",
    road: {
      both: " أرسلنا إليك {amount} بتحويلٍ بنكي، وما ردّه مزوّد الدفع يعود إلى الوسيلة التي دُفع بها، بحسب المزوّد والمصرف.",
      bank: " أرسلناه إليك بتحويلٍ بنكي.",
      provider: " يعود المبلغ إلى الوسيلة التي دُفع بها، بحسب مزوّد الدفع والمصرف.",
    },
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
        body: "Thank you. Each payment is in My impact with its receipt.",
      },
      "sponsorship_started:sponsorship": {
        title: "Your sponsorship has started",
        body: "Your first payment[ for {month}] arrived: {amount}. Its receipt is in My impact.",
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
      "payment_succeeded:sponsorship_late": {
        title: "An earlier payment of your sponsorship was recorded",
        body: "{amount} was taken[ for {month}] in its time and is recorded with us now. Its receipt is in My impact.",
        bare: "An earlier payment was taken in its time and is recorded with us now. Its receipt is in My impact.",
      },
      "payment_succeeded:guest_support": {
        title: "Your support arrived",
        body: "{amount}, one payment[ made in {month}]. Its receipt is in My impact.",
        bare: "Your payment arrived. Its receipt is in My impact.",
      },
      "payment_succeeded:sponsorship_late_end": {
        title: "A payment from before your sponsorship ended arrived",
        body: "{amount} was taken[ for {month}] before your sponsorship ended{promise}. Its receipt is in My impact.",
        bare: "A payment was taken before your sponsorship ended. Its receipt is in My impact.",
      },
      "payment_succeeded:sponsorship_late_refund": {
        title: "A payment from before your sponsorship ended arrived, and we will return it",
        body: "{amount} was taken[ for {month}] before your sponsorship ended{promise}. We will return it to you, and nothing is needed from you.",
        bare: "A payment was taken before your sponsorship ended. We will return it to you, and nothing is needed from you.",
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
      "payment_failed:sponsorship_late": {
        title: "A month of your sponsorship was not paid",
        body: "Your bank declined {amount}[ for {month}]. Open My impact and update your card. The charge may also be tried again on its own.",
        bare: "Your bank declined the charge. Open My impact and update your card. The charge may also be tried again on its own.",
      },
      "payment_failed:sponsorship_unstarted": {
        title: "The payment for your sponsorship did not go through",
        body: "Your bank declined {amount}[ for {month}], and the sponsorship has not started yet. You can try again from My impact.",
        bare: "Your bank declined the charge, and the sponsorship has not started yet. You can try again from My impact.",
      },
      "payment_failed:sponsorship_ended": {
        title: "Your sponsorship stopped because the payment did not go through",
        body: "The charge failed several times, so the sponsorship has ended{promise}. You can start again whenever you like.",
      },
      "other:sponsorship_provider_ended": {
        title: "Your sponsorship has ended",
        body: "Your subscription was cancelled on the payment page, so the sponsorship has ended{promise}. You can start again whenever you like.",
      },
      "other:sponsorship_dispute_ended": {
        title: "Your sponsorship has ended",
        body: "A charge on your card for your sponsorship was disputed with your bank, so the sponsorship has ended{promise}. You can start again whenever you like.",
      },
      "other:sponsorship_payment": {
        title: "A payment was refunded to you",
        body: "{amount}[ of your payment for {month}] was refunded to you.{road} The payment and its credit note stay in your account.",
        bare: "A payment was refunded to you. The payment and its credit note stay in your account.",
      },
      "other:guest_support:رُدّ جزءٌ من دفعتك": {
        title: "Part of your payment was refunded",
        body: "{amount}[ of your payment for {month}] was refunded to you.{road}{remains}",
        bare: "Part of your payment was refunded to you.",
      },
      "other:guest_support:رُدّت دفعتك كاملة": {
        title: "Your payment was refunded in full",
        body: "{amount}[ of your payment for {month}] was refunded to you.{road} This support has ended{promise}.",
        bare: "Your payment was refunded to you, and this support has ended.",
      },
      "other:sponsorship_first_refunded": {
        title: "Your first payment was refunded in full",
        body: "{amount}[ of your payment for {month}] was refunded to you.{road} Only this month was returned, and your sponsorship continues as it is.",
        bare: "Your first payment was refunded to you. Only this month was returned, and your sponsorship continues as it is.",
      },
      "other:sponsorship_charge_mistake": {
        title: "Your card was charged by mistake",
        body: "{amount} was taken from your card for your sponsorship[ for {month}], and it should not have been. We will return it to you, and nothing is needed from you.",
        bare: "Your card was charged for your sponsorship, and it should not have been. We will return the money to you, and nothing is needed from you.",
      },
      "other:guest_charge_mistake": {
        title: "Your card was charged by mistake",
        body: "{amount} was taken from your card[ in {month}], and it should not have been. We will return it to you, and nothing is needed from you.",
        bare: "Your card was charged, and it should not have been. We will return the money to you, and nothing is needed from you.",
      },
      "other:sponsorship_hold_refund": {
        title: "We will return what was not sent from your sponsorship",
        body: "Your sponsorship has ended{promise}. What you paid and was not sent will be returned to you, and nothing is needed from you.",
      },
      "other:sponsorship_refund_changed": {
        title: "The decision changed about money we said we would return",
        body: "We said we would return what was not sent from your sponsorship. That decision changed: what has not been returned yet will not be returned, and it is for the child you sponsored, as you intended when you paid. Nothing is needed from you.",
      },
      "other:sponsorship_refund_waits": {
        title: "The decision changed about money we said we would return",
        body: "We said we would return what was not sent from your sponsorship. That decision changed: what has not been returned yet will not be returned for now, and it stays kept for your sponsorship. Nothing is needed from you.",
      },
      "other:sponsorship_transfer_taken": {
        title: "Your payment arrived, and we will return it",
        body: "{amount} arrived after someone else had already sponsored the child, so your sponsorship did not start. We will return it to you, and nothing is needed from you.",
        bare: "Your payment arrived after someone else had already sponsored the child, so your sponsorship did not start. We will return it to you, and nothing is needed from you.",
      },
      "other:sponsorship_transfer_back": {
        title: "Your payment arrived, and we will return it",
        body: "{amount} arrived, and no open sponsorship request of yours was waiting for it. We will return it to you, and nothing is needed from you.",
        bare: "Your payment arrived, and no open sponsorship request of yours was waiting for it. We will return it to you, and nothing is needed from you.",
      },
      "other:sponsorship_request_ended": {
        title: "Your sponsorship request was closed",
        body: "The admin team closed a sponsorship request whose payment did not reach us, and nothing is needed from you. If you did send the money, write to us and we will return it to you.",
      },
      "other:sponsorship_need_fell": {
        title: "Your sponsorship is now more than the child needs",
        body: "The child's monthly need fell after you chose your amount, so your sponsorship is {amount} a month above it. It stays as you started it, and you can end it from its page whenever you like.",
        bare: "The child's monthly need fell after you chose your amount, so your sponsorship is above it. It stays as you started it, and you can end it from its page whenever you like.",
      },
      "other:transfer_moved": {
        title: "Some months wait for your answer before they are sent",
        body: "They were paid for children who then moved to another organization. They are not sent until an admin says if the first organization settled them by hand. You will find them under Transfers.",
      },
      "other:transfer_rest_back": {
        title: "The rest of a share came back to WAMY's account",
        body: "Some families took part of their shares, and the rest came back to WAMY's account. This money is not sent again by itself. You will find its total in the report.",
      },
      "other:transfer_accept": {
        title: "An amount that reached the organization waits for you to accept it",
        body: "Transfer {batch}: {amount} was sent, and {second} reached the organization. No handover in it is confirmed until you accept it.",
        bare: "No handover in the transfer is confirmed until you accept the amount that reached the organization.",
      },
      "other:transfer_accept_over": {
        title: "An amount that reached the organization waits for you to accept it",
        body: "Transfer {batch}: {amount} was sent, and {second} reached the organization. The organization gave a family more than its share, so the shares changed. No handover in it is confirmed until you accept it.",
        bare: "No handover in the transfer is confirmed until you accept the amount that reached the organization.",
      },
      "other:transfer_accept_lowered": {
        title: "An amount that reached the organization waits for you to accept it",
        body: "Transfer {batch}: {amount} was sent, and {second} reached the organization. The organization lowered the amount it had recorded before. No handover in it is confirmed until you accept it.",
        bare: "No handover in the transfer is confirmed until you accept the amount that reached the organization.",
      },
      "other:transfer_accept_late": {
        title: "An amount that reached the organization waits for you to accept it",
        body: "Transfer {batch}: {amount} was sent, and {second} reached the organization. Part of it arrived after the transfer was complete. No handover in it is confirmed until you accept it.",
        bare: "No handover in the transfer is confirmed until you accept the amount that reached the organization.",
      },
      "other:transfer_accept_rate": {
        title: "An amount that reached the organization waits for you to accept it",
        body: "Transfer {batch}: {amount} was sent, and {second} reached the organization. The platform rate cannot vouch for this amount. No handover in it is confirmed until you accept it.",
        bare: "No handover in the transfer is confirmed until you accept the amount that reached the organization.",
      },
      "other:transfer_accept_nobody": {
        title: "An amount reached the organization and no admin can accept it",
        body: "Transfer {batch}: {amount} was sent, and {second} reached the organization. Every admin took part in it or owns the organization, so a new admin is needed to accept it.",
        bare: "Every admin took part in the transfer or owns the organization, so a new admin is needed to accept the amount.",
      },
      "other:transfer_accepted": {
        title: "The amount that reached you is accepted",
        body: "Transfer {batch}: the administration accepted {amount}. Each family's share is on your page.",
        bare: "The administration accepted the amount that reached you. Each family's share is on your page.",
      },
      "other:transfer_slip_refused": {
        title: "A slip needs a new photo",
        body: "Transfer {batch}, line {line}: the administration returned the photo of the slip. The reason is on your page.",
      },
      "other:transfer_batch_overdue": {
        title: "Confirmation of receipt is late",
        body: "Transfer {batch} is past its time, and some of its handovers are not confirmed yet.",
      },
      "other:transfer_batch_overdue_accept": {
        title: "An amount reached the organization and is not accepted yet",
        body: "Transfer {batch} is past its time. What reached the organization waits for an admin to accept it, and no handover in it is confirmed before that.",
      },
      "other:transfer_batch_overdue_gap": {
        title: "Part of a transfer is not accounted for",
        body: "Transfer {batch} is past its time. Every handover in it is settled, but part of its amount is not accounted for, so it is still open.",
      },
      "other:transfer_family_waiting": {
        title: "Amounts are waiting for their families",
        body: "In transfer {batch}, some amounts have not reached their families yet. The field organization has held them past the limit.",
      },
      "other:guest_support:رُبطت كفالتك بحساب": {
        title: "Your sponsorship is linked to an account",
        body: "It and what you paid are in My impact. If you were not the one who linked it, contact us.",
      },
      "other:guest_support:رُبط دعمك بحساب": {
        title: "Your support is linked to an account",
        body: "It and what you paid are in My impact. If you were not the one who linked it, contact us.",
      },
      "other:guest_claim_late": {
        title: "Your sponsorship is linked, and its monthly charge is stopped",
        body: "The child is kept for you until {day}, and you continue it from My impact before then. If it is not continued, it ends. If it cannot be continued, or you were not the one who linked it, contact us.",
      },
      "other:sponsorship_not_resumed": {
        title: "The child is no longer held for you",
        body: "The time passed and the monthly charge did not return, so the sponsorship ended. What you paid is recorded in My impact. If you have a question, write to us.",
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
    promise: ", and nothing more will be charged",
    returning: " {amount} is still being returned to you.",
    kept: " {amount} stays as active support.",
    road: {
      both: " We sent you {amount} by bank transfer. What the payment provider returned goes back to the way you paid, and when it arrives depends on the provider and the bank.",
      bank: " We sent it to you by bank transfer.",
      provider: " When the money arrives depends on the payment provider and the bank.",
    },
  },
});

const ARABIC = /[؀-ۿ]/;

const MONEY = String.raw`(\d+(?:\.\d{2,3})?) (\p{Sc}|[A-Z]{3})(?![A-Za-z])`;

/** «50 $» في النصّ العربي هو $50 في الإنجليزي، و«50 AED» يبقى كما هو. و`before` و`after` ما يحيط به من النصّ. */
const amountsIn = (body: string, before = "", after = ""): string[] =>
  [...body.matchAll(new RegExp(before + MONEY + after, "gu"))].map(([, n, cur]) =>
    cur!.length === 1 ? `${cur}${n}` : `${n} ${cur}`,
  );

const MONTHS_AR =
  "يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر".split(" ");
const MONTH = new RegExp(`(?:(\\d{1,2}) )?(${MONTHS_AR.join("|")}) (\\d{4})`);

/** «أكتوبر 2026» أو «5 أكتوبر 2026» كما كتبته القاعدة، بلغة القارئ. */
function dateIn(body: string, locale: string, what: "month" | "day"): string | null {
  const m = MONTH.exec(body);
  if (!m) return null;
  return new Intl.DateTimeFormat(locale, {
    ...(what === "day" ? { day: "numeric" as const } : {}),
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(Date.UTC(Number(m[3]), MONTHS_AR.indexOf(m[2]!), Number(m[1] ?? 1)));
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
  const event = `${n.kind}:${n.entity ?? ""}`;
  // «… بحساب على <اسم المنصّة>»: المفتاح بلا الاسم، فاسمها في src/config وحده.
  const title = n.title.replace(/ على \S+$/, "");
  const text: Text = c.kinds[`${event}:${title}`] ?? c.kinds[event] ?? c.kinds[n.kind] ?? c.other;
  const [amount, second] = amountsIn(n.body ?? "");
  const month = dateIn(n.body ?? "", locale, "month");
  // القاعدة تقولها بصيغتين: «ولن يُخصم منك شيء» و«ولن نحصّل عنه شيئاً».
  const promise = /يُخصم منك شيء|نحصّل عنه شيئاً/.test(n.body ?? "") ? c.promise : "";
  const [returning] = amountsIn(n.body ?? "", "وما زال ", " قيد الردّ");
  const [kept] = amountsIn(n.body ?? "", "يبقى ", " دعماً قائماً");
  const remains =
    (returning ? c.returning.replace("{amount}", () => returning) : "") +
    (kept ? c.kept.replace("{amount}", () => kept) : "");
  const [sent] = amountsIn(n.body ?? "", "أرسلنا إليك ", " بتحويلٍ بنكي، وما ردّه مزوّد الدفع");
  const road = (["bank", "provider"] as const).find((r) =>
    n.body?.includes(NOTIFICATION_TEXT_COPY.ar.road[r]),
  );
  const said = text.body
    .replace(/\[(.*?)\]/, (_, part) => (month ? part.replace("{month}", month) : ""))
    .replace("{day}", () => dateIn(n.body ?? "", locale, "day") ?? "")
    .replace("{promise}", promise)
    .replace("{remains}", () => remains)
    .replace("{road}", () =>
      sent ? c.road.both.replace("{amount}", () => sent) : road ? c.road[road] : "",
    )
    .replace("{batch}", /TB-\d+/.exec(n.body ?? "")?.[0] ?? "")
    .replace("{line}", /السطر (\d+)/.exec(n.body ?? "")?.[1] ?? "")
    .replace("{second}", () => second ?? "");
  const body = amount ? said.replace("{amount}", () => amount) : (text.bare ?? said);
  return { ...n, title: text.title, body };
}
