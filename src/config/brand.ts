import raw from "./brand.json";
import { THEME_COLOR } from "./brand-colors";
import { copyOf, defineCopy } from "@/lib/locale";

/**
 * اسم المنصّة وهويتها النصّية — **المكان الوحيد**.
 *
 * لتغيير الاسم: عدّل `brand.json` ثم شغّل `bun run brand:sync`. السكربت
 * يولّد صور الشعار البريدية والأيقونات، ويكتب هجرةً تُحدّث الاسم في
 * القاعدة (رسالة الترحيب وغيرها). وفحص `brand.test.ts` يفشل إن كُتب
 * الاسم حرفياً في أي ملفٍ آخر، فلا يُنسى موضع.
 */
export const BRAND = {
  name: raw.name,
  nameLatin: raw.nameLatin,
  tagline: raw.tagline,
  slogan: raw.slogan,
  themeColor: THEME_COLOR,
  // the owner's line leads every description: whose platform this is, then what it does
  description: `${raw.owner.line}. ${raw.descriptionTemplate.replace("{name}", raw.name)}`,
  ownerLine: raw.owner.line,
  ownerName: raw.owner.name,
  ownerShort: raw.owner.short,
  /**
   * the organisation whose platform this is (see brand.json `owner`): its names, and the one
   * line by which the platform says so. Ownership only: no claim of accreditation or audit.
   */
  owner: raw.owner,
  /** «منصّةٌ من …»: the line under the platform mark wherever the owner lockup stands */
  ownerLockup: raw.owner.lockup,
  /** the lockup line cut to the short name, for the phone header where the full logo cannot fit */
  ownerLockupShort: raw.owner.lockupShort,
  /** ownership and licensing: WAMY owns the platform and may grant or license its operation */
  ownerRights: raw.owner.rights,
  ownerLogoAlt: raw.owner.logoAlt,
  /** «منصّةٌ من»: the small prefix before the owner's name (text-caption 400) */
  ownerLockupPrefix: raw.owner.lockupPrefix,
  /** the pay step's line: where the sponsorship goes, ownership only */
  ownerPayLine: raw.owner.payLine,
  /** the receipt's trust line, shown only when the payment is confirmed (thanksHeadline "paid") */
  ownerTrustLine: (receipt: string) => raw.owner.trustLine.replace("{receipt}", receipt),
  /** «أثري»: the line naming the countries whose offices published reports */
  ownerReportLine: (countries: string) => raw.owner.reportLine.replace("{country}", countries),
  /** trial: said instead of an office's name on a fictional record */
  ownerTrialNote: raw.owner.trialOwnerNote,
  /** WAMY's site, empty until WAMY supplies it; read through `ownerUrl()` */
  ownerUrlRaw: raw.owner.url,
  /**
   * the child protection (safeguarding) officer WAMY names; empty until it does, and the
   * safeguarding page then says the officer is pending. Read through `safeguardingOfficer()`.
   */
  safeguardingOfficer: raw.owner.safeguardingOfficer,
} as const;

/**
 * the privacy contact WAMY's legal team names for data requests (brand.json
 * `owner.privacyContact`); `null` while empty, and the privacy notice then says
 * «قيد الاعتماد القانوني». Never filled with an invented address.
 */
export function privacyContact(raw_: string = raw.owner.privacyContact): string | null {
  const v = raw_.trim();
  return v ? v : null;
}

/** WAMY's site from brand.json (`owner.url`), or `null` while empty or not https: never invented. */
export function ownerUrl(raw_: string = raw.owner.url): string | null {
  const v = raw_.trim();
  return /^https:\/\/[^\s]+$/.test(v) ? v : null;
}

/** WAMY's support email from brand.json (`owner.supportEmail`), or `null` while empty: never invented. */
export function supportEmail(raw_: string = raw.owner.supportEmail): string | null {
  const v = raw_.trim();
  return v.includes("@") ? v : null;
}

/** the controller's postal address from brand.json (`owner.postalAddress`), or `null` while empty. */
export function postalAddress(raw_: string = raw.owner.postalAddress): string | null {
  const v = raw_.trim();
  return v ? v : null;
}

/** the named safeguarding officer, or `null` while WAMY has not named one yet. */
export function safeguardingOfficer(
  o: { name: string; contact: string } = raw.owner.safeguardingOfficer,
): { name: string; contact: string } | null {
  const name = o.name.trim();
  const contact = o.contact.trim();
  return name && contact ? { name, contact } : null;
}

// نصوص الهوية في الفهرس: تُترجم لكل لغةٍ مفعّلة كبقية الواجهة.
const BRAND_COPY = defineCopy("config/brand", {
  ar: {
    tagline: raw.tagline,
    slogan: raw.slogan,
    description: (name: string) => raw.descriptionTemplate.replace("{name}", name),
    ownerLine: raw.owner.line,
    ownerLockup: raw.owner.lockup,
    ownerLockupShort: raw.owner.lockupShort,
    ownerRights: raw.owner.rights,
    ownerLogoAlt: raw.owner.logoAlt,
    ownerLockupPrefix: raw.owner.lockupPrefix,
    ownerPayLine: raw.owner.payLine,
    ownerTrustLine: (receipt: string) => raw.owner.trustLine.replace("{receipt}", receipt),
    ownerReportLine: (countries: string) => raw.owner.reportLine.replace("{country}", countries),
    ownerTrialNote: raw.owner.trialOwnerNote,
  },
  en: {
    tagline: "We sponsor… and we build",
    slogan: "Sponsor an orphan with a verified file",
    description: (name: string) =>
      `Sponsor an orphan with a file documented by WAMY's offices and field partners. ${name} connects you with a real child through a transparent monthly sponsorship and approved impact reports.`,
    ownerLine: "The World Assembly of Muslim Youth's orphan sponsorship platform",
    ownerLockup: "A platform of the World Assembly of Muslim Youth",
    ownerLockupShort: "A WAMY platform",
    ownerRights:
      "The platform is owned by the World Assembly of Muslim Youth (WAMY), which may authorise or license other organisations to operate it. This does not mean those organisations are accredited or audited by WAMY unless stated explicitly.",
    ownerLogoAlt: "World Assembly of Muslim Youth logo",
    ownerLockupPrefix: "A platform of",
    ownerPayLine:
      "Your sponsorship goes to the World Assembly of Muslim Youth (WAMY), which owns this platform.",
    ownerTrustLine: (receipt: string) =>
      `May God reward you. WAMY has received your support, and this is your receipt ${receipt}.`,
    ownerReportLine: (countries: string) => `Reports published by WAMY's offices in ${countries}`,
    ownerTrialNote: "An example of what a WAMY office will show",
  },
});

/** نصوص الهوية بلغة الواجهة؛ الاسم اللاتيني في غير العربية. */
export function brandFor(locale: string) {
  if (locale === "ar") return BRAND;
  const c = copyOf(BRAND_COPY, locale);
  return {
    ...BRAND,
    name: raw.nameLatin,
    tagline: c.tagline,
    slogan: c.slogan,
    description: `${c.ownerLine}. ${c.description(raw.nameLatin)}`,
    ownerLine: c.ownerLine,
    ownerLockup: c.ownerLockup,
    ownerLockupShort: c.ownerLockupShort,
    ownerRights: c.ownerRights,
    ownerLogoAlt: c.ownerLogoAlt,
    ownerLockupPrefix: c.ownerLockupPrefix,
    ownerPayLine: c.ownerPayLine,
    ownerTrustLine: c.ownerTrustLine,
    ownerReportLine: c.ownerReportLine,
    ownerTrialNote: c.ownerTrialNote,
    ownerName: raw.owner.nameLatin,
    ownerShort: raw.owner.shortLatin,
  };
}

/** عنوان صفحة: «القسم — الاسم — الشعار». */
export function pageTitle(section: string, withSlogan = true, locale = "ar"): string {
  const b = brandFor(locale);
  return withSlogan ? `${section} · ${b.name} · ${b.slogan}` : `${section} · ${b.name}`;
}
