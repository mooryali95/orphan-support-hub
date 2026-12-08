import { defineCopy } from "@/lib/locale";

export const SEARCH_COPY = defineCopy("components/admin/search", {
  ar: {
    fieldAll: "ابحث في كل الملفات",
    fieldCountry: "ابحث في ملفات دولتك",
    placeholder: "رمز طفل أو اسمه، بريد كافل، مرجع تحويل…",
    title: "بحثٌ في الإدارة",
    countryTitle: "بحثٌ في ملفات دولتك",
    hint: "أطفال، وكفلاء، وكفالات، وتحويلات، بنطاق صلاحيتك. الأسهم للتنقّل وEnter للفتح.",
    short: "اكتب حرفين على الأقلّ.",
    none: "لا نتائج.",
    failed: "تعذّر البحث. أعد المحاولة.",
    limited: "بحثٌ كثير في وقت قصير. انتظر دقيقة ثم أعد المحاولة.",
    mfa: "الكفلاء والكفالات والتحويلات تظهر بعد تفعيل التحقّق بخطوتين في هذه الجلسة.",
    groups: {
      child: "الأطفال",
      sponsor: "الكفلاء",
      sponsorship: "الكفالات",
      transfer: "التحويلات",
    },
    ref: "مرجع",
  },
  en: {
    fieldAll: "Search all files",
    fieldCountry: "Search your country's files",
    placeholder: "Child code or name, sponsor email, transfer reference…",
    title: "Search administration",
    countryTitle: "Search your country's files",
    hint: "Children, sponsors, sponsorships and transfers, within your access. Arrow keys to move, Enter to open.",
    short: "Type at least two characters.",
    none: "No results.",
    failed: "Search failed. Try again.",
    limited: "Too many searches in a short time. Wait a minute and try again.",
    mfa: "Sponsors, sponsorships and transfers appear once this session passes two-step verification.",
    groups: {
      child: "Children",
      sponsor: "Sponsors",
      sponsorship: "Sponsorships",
      transfer: "Transfers",
    },
    ref: "Ref",
  },
});

/** The field and dialog names for a scope: the whole administration, or one country's files. */
/** نطاق البحث كما يراه صاحبه: الإدارة كل الملفات، وفريق الدولة ملفات دوله وحدها. */
export type SearchScope = "all" | "country";

/** عنوان الحقل بحسب الدور، فلا يُوعَد فريق الدولة بما لا يصله ولا تُضيَّق الإدارة. */
export function searchFieldLabel(
  t: { fieldAll: string; fieldCountry: string },
  scope: SearchScope,
): string {
  return scope === "all" ? t.fieldAll : t.fieldCountry;
}

export function searchLabels(
  t: { fieldAll: string; fieldCountry: string; title: string; countryTitle: string },
  scope: SearchScope,
) {
  return {
    field: searchFieldLabel(t, scope),
    title: scope === "country" ? t.countryTitle : t.title,
  };
}
