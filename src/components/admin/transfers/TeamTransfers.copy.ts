import { defineCopy, pluralOf } from "@/lib/locale";

/** ما يقرؤه الغلاف الخفيف قبل أن تُفتح الشاشة: عنوانها وعدد ما ينتظر، وبقيّة النصوص مع الشاشة. */
export const TEAM_TRANSFERS_COPY = defineCopy("components/admin/transfers/team", {
  ar: {
    title: "تحويل الكفالات إلى الجهات الميدانية",
    turnsCount: pluralOf(
      {
        one: "خطوةٌ تنتظرك",
        two: "خطوتان تنتظرانك",
        few: "{0} خطوات تنتظرك",
        many: "{0} خطوةً تنتظرك",
        other: "{0} خطوة تنتظرك",
      },
      0,
      "ar",
    ),
  },
  en: {
    title: "Sponsorship transfers to field organizations",
    turnsCount: pluralOf({
      one: "{0} step waiting for you",
      other: "{0} steps waiting for you",
    }),
  },
});
