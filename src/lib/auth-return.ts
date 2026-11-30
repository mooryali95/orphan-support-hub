/**
 * العودة بعد الدخول: `returnTo` مسارٌ داخلي من الأصل نفسه وحده، وإلّا `/today`.
 * والتحويل إلى `/auth` يحمل لغة الزائر (`?lang=`) فلا يرى الدخول بلغةٍ أخرى.
 */
import { langOfSearch } from "@/lib/locale-request";

export const DEFAULT_RETURN = "/today";

export function safeReturnTo(value: string | undefined | null): string {
  if (
    !value ||
    !value.startsWith("/") ||
    /^\/[/\\]/.test(value) ||
    // a backslash or a control character (code point below 0x20)
    [...value].some((ch) => ch === "\\" || ch.charCodeAt(0) < 0x20)
  )
    return DEFAULT_RETURN;
  try {
    const url = new URL(value, "https://local.invalid");
    if (url.origin !== "https://local.invalid") return DEFAULT_RETURN;
    return url.pathname + url.search + url.hash;
  } catch {
    return DEFAULT_RETURN;
  }
}

/** بحث صفحة الدخول لمن حُجب عن مسارٍ محمي: الوجهة، ولغته إن جاءت في الرابط. */
export function authSearchFor(href: string): { returnTo: string; lang?: string } {
  const returnTo = safeReturnTo(href);
  const q = href.indexOf("?");
  const lang = q >= 0 ? langOfSearch(href.slice(q + 1).split("#")[0]) : null;
  return lang ? { returnTo, lang } : { returnTo };
}
