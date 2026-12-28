import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { formatMoneyPaid } from "@/lib/format";
import type { InboxKind } from "@/lib/inbox.functions";
import { copyOf, defineCopy, type Locale } from "@/lib/locale";

import { moneyWords } from "./money-words";

const COPY = defineCopy("components/admin/today/inbox-line", {
  ar: {
    donor: {
      waqf: "وقف",
      foundation: "مؤسسة",
      company: "شركة",
      corporate: "شركة",
      charity: "جمعية خيرية",
      ngo: "منظّمة غير ربحية",
      association: "جمعية",
      mosque: "مسجد",
      family: "عائلة",
      government: "جهة حكومية",
      individual: "فرد",
    } as Record<string, string>,
    pledge: {
      orphan: "لطفل",
      group: "لمجموعة أطفال",
      institution: "لمؤسسة",
      region: "لمنطقة",
      country: "لدولة",
    } as Record<string, string>,
    role: {
      supervisor: "المشرف",
      jurist: "الفقيه",
      guardian: "الوليّ",
      trustee: "الوصيّ",
      mentor: "المرشد",
    } as Record<string, string>,
    unlock: {
      edit: "تصحيح بيانات",
      archive: "خروج الطفل من البرنامج",
      unlock: "رفع القفل",
      rowad_update: "تعديلٌ في منصّة التشغيل",
      rowad_delete: "حذفٌ في منصّة التشغيل",
    } as Record<string, string>,
    source: { wamy: "الندوة", rowad: "منصّة التشغيل" } as Record<string, string>,
    approvals: (n: string, of: string) => `الموافقات ${n} من ${of}`,
  },
  en: {
    donor: {
      waqf: "Endowment",
      foundation: "Foundation",
      company: "Company",
      corporate: "Company",
      charity: "Charity",
      ngo: "Non-profit",
      association: "Association",
      mosque: "Mosque",
      family: "Family",
      government: "Government body",
      individual: "Individual",
    } as Record<string, string>,
    pledge: {
      orphan: "For a child",
      group: "For a group of children",
      institution: "For an institution",
      region: "For a region",
      country: "For a country",
    } as Record<string, string>,
    role: {
      supervisor: "Supervisor",
      jurist: "Jurist",
      guardian: "Guardian",
      trustee: "Trustee",
      mentor: "Mentor",
    } as Record<string, string>,
    unlock: {
      edit: "Data correction",
      archive: "The child leaves the programme",
      unlock: "Lift the lock",
      rowad_update: "A change on the operating platform",
      rowad_delete: "A deletion on the operating platform",
    } as Record<string, string>,
    source: { wamy: "WAMY", rowad: "The operating platform" } as Record<string, string>,
    approvals: (n: string, of: string) => `${n} of ${of} approvals`,
  },
});

/** كلماتُ هذه الرموز نفسها في لوح البند (`context-fields.ts`). */
export const inboxWords = (locale: Locale) => copyOf(COPY, locale);

/** «100.00 USD» كما تكتبه القاعدة، لا جزءاً من مرجعٍ أطول. */
const MONEY = /(?<![\w.])(\d+(?:\.\d+)?) ([A-Z]{3})(?!\w)/g;
/** «شهر 2026-11، 2026-12»: اسم الشهر يكفي وحده، فتسقط كلمة «شهر» قبله. */
const MONTHS = /(?:شهر )?(?<![\w-])(\d{4}-\d{2})(?![\w-])/g;
/** مرجع المزوّد: حروفٌ لاتينية متّصلة طويلة لا مسافة فيها. */
const REFERENCE = /^[\w-]{20,}$/;

/** بنود المال («اليوم»): عنوانُها قد يكون من كلام القاعدة لا اسماً. */
const isMoney = (kind: InboxKind | undefined, locale: Locale) =>
  locale !== "ar" && (kind === "money_issue" || kind === "transfer" || kind === "pledge");

/** عنوان البند: اسمٌ كما هو، إلا بند مالٍ لا طفل له («دفعة») فبلغة قارئه. */
export const inboxTitle = (kind: InboxKind | undefined, title: string, locale: Locale) =>
  isMoney(kind, locale) ? (moneyWords()?.moneyTitle(title, locale) ?? title) : title;

/**
 * سطر البند كما يُقرأ: القاعدة تكتبه مرّةً بنصّ المبالغ والأشهر والرموز، وهنا تصير مبالغَ وأسماء شهورٍ
 * وكلمات. وكلامُها نفسه تُحمَّل ترجمتُه لمن لا يقرأ العربية (`money-words.ts`). `brief` لصفّ القائمة: يسقط مرجع
 * المزوّد، ويبقى في اللوح حيث يُعمل به.
 */
export function inboxLine(
  kind: InboxKind,
  line: string,
  locale: Locale,
  { brief = false }: { brief?: boolean } = {},
): string {
  const c = copyOf(COPY, locale);
  // رموز القاعدة التي قد يحملها سطر هذا النوع؛ وغيرها نصٌّ كُتب للقراءة.
  const words: Record<string, string> =
    kind === "donor"
      ? c.donor
      : kind === "pledge"
        ? c.pledge
        : kind === "unlock"
          ? c.unlock
          : kind === "circle_role" || kind === "circle_role_renewal"
            ? c.role
            : {};
  return line
    .split(" · ")
    .filter((part) => part && !(brief && REFERENCE.test(part)))
    .map((part) => {
      if (words[part]) return words[part];
      const votes = kind === "unlock" ? /^(\d+)\/(\d+)$/.exec(part) : null;
      if (votes) return c.approvals(votes[1]!, votes[2]!);
      // مصدرٌ لا نعرف رمزه يُقال كما تقوله القاعدة حين لا تعرف مصدره.
      const known =
        kind === "discrepancy"
          ? part.replace(/(?<= )[a-z_]+$/, (code) => c.source[code] ?? "المصدر")
          : part;
      const said = locale === "ar" ? known : (moneyWords()?.rowPart(kind, known, locale) ?? known);
      return said
        .replace(MONEY, (_, n: string, cur: string) => formatMoneyPaid(n, cur, locale))
        .replace(MONTHS, (_, ym: string) => monthLabel(ym, locale));
    })
    .join(" · ");
}
