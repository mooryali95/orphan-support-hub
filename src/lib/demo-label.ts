/**
 * رموز العيّنات (DEMO-…) داخلية لا تُعرض للزائر: يرى بدلها «ملف نموذجي» أو «إيصال نموذجي» أو
 * «فاتورة نموذجية». وحدةٌ مشتركة آمنة للمتصفّح، يستعملها الكود الحقيقي وكود التجربة معاً، وهي في
 * الحزمة الأولى فتبقى صغيرة (ميزانية صفحات الرؤية). معرّف العيّنة بصورتيه (DEMO- وtry-) في
 * `sample-id.ts`.
 */
import type { Locale } from "@/lib/locale";

/** a raw sample code as it must never appear in rendered text */
export const DEMO_CODE_RE = /DEMO-[A-Z]/;

export type CodeKind = "file" | "receipt" | "invoice";

const SAMPLE_AR = { file: "ملف نموذجي", receipt: "إيصال نموذجي", invoice: "فاتورة نموذجية" };

export const isDemoCode = (code: string | null | undefined): boolean =>
  !!code && /^DEMO-/.test(code);

/** the code a person may see: a human label for a sample, the code itself otherwise */
export function displayCode(
  code: string | null | undefined,
  locale: Locale,
  kind: CodeKind = "file",
): string {
  return isDemoCode(code) ? (locale === "ar" ? SAMPLE_AR[kind] : `Sample ${kind}`) : (code ?? "");
}

/** the code font for a real code only: a sample's label is words, set in the reading font */
export const codeFont = (code: string | null | undefined): string =>
  isDemoCode(code) ? "font-sans" : "font-mono";
