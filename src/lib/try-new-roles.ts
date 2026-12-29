/**
 * بيانات شاشتَي «مسؤول الحماية» و«المحاسب» في العرض وقواعدهما. كلّه في الجلسة، ولا يصل الخادم.
 * الدوران قيد الإعداد: لا حساب حقيقياً يحملهما بهذه الحدود بعد، ويلزمهما هجرةٌ مستقلّة.
 */
import { readTrial, writeTrial } from "@/lib/try-support";

type Text = { ar: string; en: string };

/* ───────────── مسؤول الحماية ───────────── */

export type ReportStage = "new" | "following" | "escalated" | "closed";
export type Report = {
  /** الرقم الذي يحمله المُبلِّغ (`safeguarding_ref`) */
  ref: string;
  /** رقم ملفّ الطفل، أو `null` لبلاغٍ لا يخصّ طفلاً بعينه */
  file: string | null;
  hours: number;
  text: Text;
  from: Text;
  stage: ReportStage;
};
export type ChildCard = { file: string; name: Text; age: number; country: string };

export const CHILD_CARDS: readonly ChildCard[] = [
  { file: "SN-0142", name: { ar: "سلمى", en: "Salma" }, age: 9, country: "SN" },
  { file: "KE-0077", name: { ar: "يوسف", en: "Yusuf" }, age: 11, country: "KE" },
  { file: "AL-0031", name: { ar: "مريم", en: "Maryam" }, age: 7, country: "AL" },
];

export const REPORTS: readonly Report[] = [
  {
    ref: "H-7C21A90E",
    file: "SN-0142",
    hours: 3,
    text: {
      ar: "انقطعت الطفلة عن المدرسة منذ أسبوعين، ولا يردّ أحدٌ من البيت على الهاتف.",
      en: "The child has been away from school for two weeks, and nobody at home answers the phone.",
    },
    from: { ar: "معلّمة", en: "A teacher" },
    stage: "new",
  },
  {
    ref: "H-19F4B6D2",
    file: null,
    hours: 0,
    text: {
      ar: "طلب مني شخصٌ في مجموعة محادثة صور أطفالٍ وقال إنه يعمل مع المنصّة.",
      en: "Someone in a chat group asked me for children's photos and said they work with the platform.",
    },
    from: { ar: "بلا اسم", en: "Anonymous" },
    stage: "new",
  },
  {
    ref: "H-52E08C7B",
    file: "KE-0077",
    hours: 26,
    text: {
      ar: "انتقل الطفل إلى بيت أحد الأقارب من غير أن تعلم الجهة، وأسرته تطلب المساعدة.",
      en: "The child moved to a relative's home without the organization knowing, and the family is asking for help.",
    },
    from: { ar: "مشرف ميداني", en: "A field supervisor" },
    stage: "following",
  },
  {
    ref: "H-A3D65F18",
    file: "AL-0031",
    hours: 50,
    text: {
      ar: "نُشر عنوان البيت في صفحةٍ عامّة على الإنترنت، وتطلب الأسرة إزالته.",
      en: "The home address was posted on a public web page, and the family wants it removed.",
    },
    from: { ar: "وليّ الطفلة", en: "The child's guardian" },
    stage: "escalated",
  },
];

/** موعد أوّل ردّ على بلاغ حماية: ساعةٌ واحدة، كما في المنصّة. */
export const FIRST_RESPONSE_HOURS = 1;
export const NOTE_MIN = 10;

export const TARGETS = ["wamy", "country_office", "child_services", "police"] as const;
export type Target = (typeof TARGETS)[number];

export type ProtectionStep = "follow" | "escalate" | "close" | "freeze" | "unfreeze";
export type ProtectionState = {
  stages: Record<string, ReportStage>;
  frozen: Record<string, boolean>;
  log: Array<{ step: ProtectionStep; about: string; at: string }>;
};
export const NO_PROTECTION: ProtectionState = { stages: {}, frozen: { "AL-0031": true }, log: [] };

const PROTECTION_KEY = "try-protection:v1";
export const loadProtection = () => readTrial(PROTECTION_KEY, NO_PROTECTION);
export const saveProtection = (s: ProtectionState) => writeTrial(PROTECTION_KEY, s);

export const noteOk = (note: string) => note.trim().length >= NOTE_MIN;

export const stageOf = (s: ProtectionState, r: Report): ReportStage => s.stages[r.ref] ?? r.stage;
export const isOverdue = (s: ProtectionState, r: Report) =>
  stageOf(s, r) === "new" && r.hours >= FIRST_RESPONSE_HOURS;

/** المتأخّر أوّلاً، ثم الجديد، ثم ما يُتابَع، والمغلق آخراً. */
export function sortReports(s: ProtectionState, list: readonly Report[] = REPORTS): Report[] {
  const rank = (r: Report) =>
    isOverdue(s, r) ? 0 : ["new", "following", "escalated", "closed"].indexOf(stageOf(s, r)) + 1;
  return [...list].sort((a, b) => rank(a) - rank(b) || b.hours - a.hours);
}

/** خطوةٌ واحدة في الحال والسجلّ معاً. لا يُغلق بلاغٌ لم يُصعَّد: تعود الحال كما كانت. */
export function protectionStep(
  s: ProtectionState,
  step: ProtectionStep,
  about: string,
  at: string,
): ProtectionState {
  const log = [{ step, about, at }, ...s.log].slice(0, 40);
  if (step === "freeze" || step === "unfreeze")
    return { ...s, frozen: { ...s.frozen, [about]: step === "freeze" }, log };
  const report = REPORTS.find((r) => r.ref === about);
  if (!report) return s;
  const now = stageOf(s, report);
  if (step === "follow" && now !== "new") return s;
  if (step === "escalate" && now === "closed") return s;
  if (step === "close" && now !== "escalated") return s;
  const next = { follow: "following", escalate: "escalated", close: "closed" } as const;
  return { ...s, stages: { ...s.stages, [about]: next[step] }, log };
}

/* ───────────── المحاسب ───────────── */

export type Payment = {
  ref: string;
  /** المحاسب يعرف الطفل برقم ملفّه وحده */
  file: string;
  month: string;
  currency: string;
  paid: number;
  fee: number;
  arrived: number;
};
export const PAYMENTS: readonly Payment[] = [
  {
    ref: "INV-20418",
    file: "SN-0142",
    month: "2026-12",
    currency: "USD",
    paid: 50,
    fee: 1.75,
    arrived: 48.25,
  },
  {
    ref: "INV-20421",
    file: "KE-0077",
    month: "2026-12",
    currency: "USD",
    paid: 50,
    fee: 1.75,
    arrived: 46.25,
  },
  {
    ref: "INV-20425",
    file: "AL-0031",
    month: "2026-12",
    currency: "EUR",
    paid: 40,
    fee: 1.46,
    arrived: 38.54,
  },
  {
    ref: "INV-20430",
    file: "SN-0156",
    month: "2026-12",
    currency: "USD",
    paid: 75,
    fee: 2.5,
    arrived: 72.5,
  },
];

export type Batch = {
  id: string;
  org: Text;
  month: string;
  currency: string;
  lines: ReadonlyArray<{ file: string; amount: number; held?: true }>;
  /** جُهِّزت قبل اليوم وتنتظر مديراً */
  prepared?: true;
};
export const BATCHES: readonly Batch[] = [
  {
    id: "T-118",
    org: { ar: "جهة نموذجية في السنغال", en: "Sample organization in Senegal" },
    month: "2026-11",
    currency: "USD",
    lines: [
      { file: "SN-0142", amount: 48.25, held: true },
      { file: "SN-0156", amount: 72.5 },
      { file: "SN-0163", amount: 48.25 },
    ],
  },
  {
    id: "T-119",
    org: { ar: "جهة نموذجية في كينيا", en: "Sample organization in Kenya" },
    month: "2026-11",
    currency: "USD",
    lines: [
      { file: "KE-0077", amount: 48.25 },
      { file: "KE-0081", amount: 48.25 },
    ],
  },
  {
    id: "T-116",
    org: { ar: "جهة نموذجية في ألبانيا", en: "Sample organization in Albania" },
    month: "2026-11",
    currency: "EUR",
    lines: [{ file: "AL-0044", amount: 38.54 }],
    prepared: true,
  },
];

export type Refund = { id: string; ref: string; file: string; currency: string; amount: number };
export const REFUNDS: readonly Refund[] = [
  { id: "R-31", ref: "INV-20377", file: "KE-0081", currency: "USD", amount: 50 },
  { id: "R-32", ref: "INV-20390", file: "AL-0044", currency: "EUR", amount: 40 },
];

export type AccountantState = {
  payments: Record<string, "matched" | "difference">;
  batches: Record<string, true>;
  /** مرجع التحويل البنكي لكلّ ردٍّ سُجّل */
  refunds: Record<string, string>;
};
export const NO_ACCOUNTS: AccountantState = { payments: {}, batches: {}, refunds: {} };

const ACCOUNTANT_KEY = "try-accountant:v1";
export const loadAccountant = () => readTrial(ACCOUNTANT_KEY, NO_ACCOUNTS);
export const saveAccountant = (s: AccountantState) => writeTrial(ACCOUNTANT_KEY, s);

const cents = (n: number) => Math.round(n * 100);
/** ما ينقص عن المتوقَّع: المدفوع ناقصاً الرسم وما وصل، بالسنت فلا يتسرّب كسر. */
export const differenceOf = (p: Payment) => (cents(p.paid) - cents(p.fee) - cents(p.arrived)) / 100;

/** يطابق ما تساوى، ويسجّل فرقاً على ما لم يتساوَ. لا طريق لمطابقة دفعةٍ فيها فرق. */
export function settlePayment(s: AccountantState, p: Payment): AccountantState {
  const state = differenceOf(p) === 0 ? "matched" : "difference";
  return { ...s, payments: { ...s.payments, [p.ref]: state } };
}

/** مجموع الدفعة بلا الموقوف. */
export const batchTotal = (b: Batch) =>
  b.lines.reduce((sum, l) => (l.held ? sum : sum + cents(l.amount)), 0) / 100;
export const batchWaits = (s: AccountantState, b: Batch) => !!b.prepared || !!s.batches[b.id];

export const bankRefOk = (ref: string) => ref.trim().length >= 4;

export type CurrencyLine = { currency: string; paid: number; fee: number; arrived: number };
/** مجموعٌ لكلّ عملةٍ وحدها: لا تُجمع عملتان ولا تُحوَّل إحداهما. */
export function currencyLines(list: readonly Payment[] = PAYMENTS): CurrencyLine[] {
  const by = new Map<string, CurrencyLine>();
  for (const p of list) {
    const c = by.get(p.currency) ?? { currency: p.currency, paid: 0, fee: 0, arrived: 0 };
    by.set(p.currency, {
      currency: p.currency,
      paid: (cents(c.paid) + cents(p.paid)) / 100,
      fee: (cents(c.fee) + cents(p.fee)) / 100,
      arrived: (cents(c.arrived) + cents(p.arrived)) / 100,
    });
  }
  return [...by.values()];
}

/** ملفّ المدفوعات: رقم الملفّ لا اسم الطفل. العلامة الأولى ليقرأ Excel العربية. */
export function paymentsCsv(head: readonly string[], list: readonly Payment[] = PAYMENTS): string {
  const rows = list.map((p) =>
    [p.ref, p.file, p.month, p.currency, p.paid, p.fee, p.arrived, differenceOf(p)].join(","),
  );
  return `\uFEFF${[head.join(","), ...rows].join("\r\n")}\r\n`;
}

/** الزرّ المضغوط زال بعد أن أدّى عمله: يعود التركيز إلى صفّه، بلا تمرير. */
export function refocus(id: string) {
  setTimeout(() => {
    const el = document.getElementById(id);
    if (!el || el.contains(document.activeElement)) return;
    el.setAttribute("tabindex", "-1");
    el.focus({ preventScroll: true });
  }, 50);
}
