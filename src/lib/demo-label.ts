/**
 * رموز العيّنات (DEMO-…) معرّفاتٌ داخلية لا تُعرض للزائر: يرى بدلها «ملف نموذجي».
 * وحدةٌ مشتركة آمنة للمتصفّح، يستعملها الكود الحقيقي وكود التجربة معاً.
 */
import type { Locale } from "@/lib/locale";

/** a raw sample code as it must never appear in rendered text */
export const DEMO_CODE_RE = /DEMO-[A-Z]/;

const SAMPLE_AR = "ملف نموذجي";
const SAMPLE_EN = "Sample file";

export const isDemoCode = (code: string | null | undefined): boolean =>
  !!code && /^DEMO-/.test(code);

/** the code a person may see: a human label for a sample, the code itself otherwise */
export function displayCode(code: string | null | undefined, locale: Locale): string {
  if (!code) return "";
  return isDemoCode(code) ? (locale === "ar" ? SAMPLE_AR : SAMPLE_EN) : code;
}
