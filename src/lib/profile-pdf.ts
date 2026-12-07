/**
 * The introductory profile, built from `docs/profile` (see its README.ar.md): Arabic and an English
 * edition from the same sources. Update the sizes after a rebuild (locked by profile-pdf.test.ts).
 */
export const PROFILE_PDFS = {
  ar: { href: "/brand/kahatayn-profile.pdf", kb: 838 },
  en: { href: "/brand/kahatayn-profile.en.pdf", kb: 872 },
} as const;

/** Arabic readers get the Arabic edition; every other locale gets the English one. */
export function profilePdfFor(locale: string): { href: string; kb: number } {
  return locale === "ar" ? PROFILE_PDFS.ar : PROFILE_PDFS.en;
}
