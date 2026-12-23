import type { OutgoingEmail } from "./types";
import { BRAND, brandFor } from "@/config/brand";
import { COLORS } from "@/config/brand-colors";
import { formatMoneyExact } from "@/lib/format";
import { dirOf, type Locale } from "@/lib/locale";
import { arCount, SESSIONS, type ArForms } from "@/lib/plural";

const TIMES: ArForms = {
  zero: "",
  one: "مرّةً واحدة",
  two: "مرّتين",
  few: "{n} مرّات",
  many: "{n} مرّة",
  other: "{n} مرّة",
};
const PLEDGES: ArForms = {
  zero: "",
  one: "تعهّدٌ واحد",
  two: "تعهّدان",
  few: "{n} تعهّدات",
  many: "{n} تعهّداً",
  other: "{n} تعهّد",
};
const MEASURES: ArForms = {
  zero: "",
  one: "قياسٌ واحد",
  two: "قياسان",
  few: "{n} قياسات",
  many: "{n} قياساً",
  other: "{n} قياس",
};
const REPORTS: ArForms = {
  zero: "",
  one: "تقريرٌ واحد",
  two: "تقريران",
  few: "{n} تقارير",
  many: "{n} تقريراً",
  other: "{n} تقرير",
};

/**
 * قوالب البريد — عربية، اتجاهها من اليمين.
 *
 * ثلاث قواعد تحكم بناءها، وكلّها من قيود عملاء البريد لا من الذوق:
 *
 *  1. **جداول لا flexbox.** Outlook يرسم بمحرّك Word، ولا يعرف flex ولا
 *     grid. الجدول هو التخطيط الوحيد الذي يُرسم في كل مكان.
 *  2. **أنماط مضمَّنة لا صفحة أنماط.** Gmail يُسقط `<style>` في بعض
 *     السياقات، فما لم يكن على العنصر نفسه قد لا يصل.
 *  3. **`dir="rtl"` على الجسم والجدول معاً.** بعض العملاء لا يورّث
 *     الاتجاه إلى الجداول، فيُقلب النصّ العربي.
 *
 * ولا صور خارجية: أكثر العملاء يحجبها افتراضياً، فرسالة تعتمد عليها
 * تصل فارغة.
 */

const NAVY = COLORS.light.greenDeep;
const BLUE = COLORS.light.green;
const INK = COLORS.light.goldInk;
const MUTED = COLORS.light.muted;
const BORDER = COLORS.light.line;
const PAPER = COLORS.light.paper;
const TEXT = COLORS.light.ink;

function shell(
  heading: string,
  bodyHtml: string,
  cta?: { label: string; url: string },
  { locale = "ar" as Locale, note = `وصلتك هذه الرسالة لأن لديك حساباً في ${BRAND.name}.` } = {},
) {
  const brand = brandFor(locale);
  const dir = dirOf(locale);
  return `<!doctype html>
<html lang="${locale}" dir="${dir}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body dir="${dir}" style="margin:0;padding:0;background:${PAPER};font-family:Tahoma,Arial,sans-serif;">
<table dir="${dir}" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};padding:24px 12px;">
<tr><td align="center">
  <table dir="${dir}" role="presentation" width="100%" cellpadding="0" cellspacing="0"
         style="max-width:560px;background:#ffffff;border:1px solid ${BORDER};border-radius:14px;overflow:hidden;">
    <tr><td style="height:4px;background:${BLUE};font-size:0;line-height:0;">&nbsp;</td></tr>
    <tr><td style="padding:24px 24px 8px;">
      <div style="font-size:20px;font-weight:bold;color:${NAVY};">${brand.name}</div>
      <div style="font-size:12px;color:${MUTED};margin-top:2px;">${brand.tagline}</div>
    </td></tr>
    <tr><td style="padding:8px 24px 0;">
      <h1 style="margin:0;font-size:18px;color:${NAVY};">${heading}</h1>
    </td></tr>
    <tr><td style="padding:12px 24px 4px;font-size:14px;line-height:26px;color:${TEXT};">
      ${bodyHtml}
    </td></tr>
    ${
      cta
        ? `<tr><td style="padding:16px 24px 4px;">
      <a href="${cta.url}" style="display:inline-block;background:${BLUE};color:#ffffff;
         text-decoration:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:bold;">${cta.label}</a>
    </td></tr>`
        : ""
    }
    <tr><td style="padding:20px 24px 24px;font-size:11px;line-height:20px;color:${MUTED};border-top:1px solid ${BORDER};margin-top:16px;">
      ${note}<br>
      ${brand.ownerLine}
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

function plain(
  heading: string,
  lines: string[],
  cta?: { label: string; url: string },
  locale: Locale = "ar",
) {
  const brand = brandFor(locale);
  return [
    `${brand.name} — ${heading}`,
    "",
    ...lines,
    ...(cta ? ["", `${cta.label}: ${cta.url}`] : []),
    "",
    brand.ownerLine,
  ].join("\n");
}

export type TemplateInput = {
  to: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  baseUrl: string;
};

/**
 * الإشعار نفسه هو مصدر النصّ.
 *
 * فلا يمكن أن يقول التطبيق شيئاً ويقول البريد شيئاً آخر — وهو تناقض
 * يظهر حتماً حين يُصاغ النصّان في موضعين.
 */
/**
 * معاينةٌ نصّية فقط — لا يُرسل بها شيء. الإرسال كلّه عبر قالب
 * email-templates/notification.tsx (برابط إلغاء الاشتراك) من email-outbox.server.ts.
 */
export function renderNotificationEmail(input: TemplateInput): OutgoingEmail {
  const url = input.link ? `${input.baseUrl.replace(/\/$/, "")}${input.link}` : null;
  const cta = url ? { label: ctaLabel(input.kind), url } : undefined;
  const bodyText = input.body ?? "";

  const paragraphs = [
    `<p style="margin:0 0 12px;">${escapeHtml(bodyText)}</p>`,
    kindNote(input.kind),
  ]
    .filter(Boolean)
    .join("");

  return {
    to: input.to,
    subject: `${input.title} — ${BRAND.name}`,
    text: plain(input.title, [bodyText, stripTags(kindNote(input.kind))].filter(Boolean), cta),
    html: shell(escapeHtml(input.title), paragraphs, cta),
  };
}

function ctaLabel(kind: string): string {
  switch (kind) {
    case "report_published":
      return "اقرأ التقرير";
    case "orphan_approved":
    case "orphan_rejected":
    case "report_rejected":
      return "افتح مساحة الجهة";
    case "welcome":
      return "تصفّح الملفات";
    default:
      return "افتح لوحتك";
  }
}

/** سطر يُضاف حسب نوع الحدث — يمنع رسالة جافّة بلا سياق. */
function kindNote(kind: string): string {
  const note: Record<string, string> = {
    payment_failed: "تغيير البطاقة يتم في صفحة مزوّد الدفع الآمنة، ولا نرى رقمها.",
    sponsorship_started: "تتابع كفالتك وما يُعتمد عنها من تقارير في «أثري».",
    pledge_preparing: "يجهّز المكتب تبرّعك الآن. حين يُسلَّم يظهر مستنده في «أثري».",
    pledge_delivered: "مستند التسليم محفوظ في لوحتك، تحت «أثر تعهّداتك».",
    report_published: "التقرير معتمد من الإدارة بعد مراجعة ما رفعته الجهة الميدانية.",
    welcome: "كل ملفّ معروض توثّقه جهة ميدانية تعمل تحت مظلّة الندوة، وتعتمده الإدارة قبل نشره.",
  };
  const line = note[kind];
  return line ? `<p style="margin:0;color:${MUTED};font-size:13px;">${escapeHtml(line)}</p>` : "";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, "").trim();
}

export type MonthlyDigest = {
  /** ما دفعه في الثلاثين يوماً، كلّ عملةٍ وحدها وبعد ما رُدّ: لا جمع بين عملتين ولا تحويل */
  gave: readonly { amount: number; currency: string }[];
  delivered_months: number;
  reports: number;
  units: number;
  traits: number;
  pledges_delivered: number;
};

/** ما دفعه الكافل بكلّ عملةٍ وحدها، بعد ما رُدّ إليه: عملتان لا تُجمعان في رقم. */
export function gaveByCurrency(
  rows: readonly {
    amount: number | string;
    refunded_amount?: number | string | null;
    currency: string;
  }[],
): MonthlyDigest["gave"] {
  const by = new Map<string, number>();
  for (const r of rows) {
    const kept = Number(r.amount) - Number(r.refunded_amount ?? 0);
    by.set(r.currency, (by.get(r.currency) ?? 0) + kept);
  }
  return [...by].map(([currency, amount]) => ({ currency, amount })).filter((g) => g.amount > 0);
}

const en = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/**
 * ملخّص آخر ثلاثين يوماً، يُقرأ في «رحلتي» وحدها: لا شيء يرسله بالبريد، وهو يقول ذلك.
 *
 * تُبنى من `my_monthly_digest` ودفعات الكافل، ولا تذكر إلا ما حدث فعلاً؛ والسطر الذي
 * قيمته صفر لا يُكتب.
 */
export function renderMonthlyDigest(
  to: string,
  d: MonthlyDigest,
  baseUrl: string,
  locale: Locale = "ar",
): OutgoingEmail {
  const ar = locale === "ar";
  const gave = d.gave
    .filter((g) => g.amount > 0)
    .map((g) => formatMoneyExact(g.amount, g.currency, locale));
  // صياغةٌ لا تفترض جنس القارئ، وجمعٌ بقواعد العربية لا «${n} جلسة» دائماً.
  const lines = [
    gave.length > 0 &&
      (ar
        ? `دفعت لكفالاتك ${gave.join("، و")}.`
        : `You paid ${gave.join(" and ")} for your sponsorships.`),
    d.delivered_months > 0 &&
      (ar
        ? `وصلت الكفالة إلى الطفل ${arCount(d.delivered_months, TIMES)} موثّقةً بمستند.`
        : `Sponsorship reached the child ${en(d.delivered_months, "once", "times")}, with a document.`),
    d.pledges_delivered > 0 &&
      (ar
        ? `سُلّم من تعهّداتك العينية أو التأهيلية: ${arCount(d.pledges_delivered, PLEDGES)}.`
        : `Of your in-kind or qualification pledges, ${en(d.pledges_delivered, "one was", "were")} delivered.`),
    d.units > 0 &&
      (ar
        ? `اجتاز من تكفلهم ${arCount(d.units, SESSIONS)} في رحلة التأهيل.`
        : `The children you sponsor passed ${en(d.units, "one session", "sessions")} in their qualification.`),
    d.traits > 0 &&
      (ar
        ? `سُجّل لسماتهم ${arCount(d.traits, MEASURES)} جديد.`
        : `${en(d.traits, "One new trait measurement was", "new trait measurements were")} recorded.`),
    d.reports > 0 &&
      (ar
        ? `نُشر عن أثر كفالتك ${arCount(d.reports, REPORTS)}.`
        : `${en(d.reports, "One report was", "reports were")} published about your sponsorship.`),
  ].filter((l): l is string => Boolean(l));
  const quiet = ar
    ? "لم يُسجَّل جديد في هذه المدّة. ما يُسجَّل تجده في أثري."
    : "Nothing new was recorded in this time. What is recorded shows in My impact.";
  const body = lines.length ? lines : [quiet];
  const url = `${baseUrl.replace(/\/$/, "")}/dashboard`;
  const cta = { label: ar ? "افتح «رحلتي»" : "Open My journey", url };
  const heading = ar ? "ملخّص آخر ثلاثين يوماً" : "Your last thirty days";
  const note = ar
    ? "يُعرض هذا الملخّص هنا حين تفتحه، ولا يُرسل بالبريد."
    : "This summary shows here when you open it. It is not sent by email.";
  return {
    to,
    subject: `${heading} — ${brandFor(locale).name}`,
    text: plain(heading, body, cta, locale),
    html: shell(
      heading,
      body.map((l) => `<p style="margin:0 0 10px;">${escapeHtml(l)}</p>`).join(""),
      cta,
      { locale, note },
    ),
  };
}
