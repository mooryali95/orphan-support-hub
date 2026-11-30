/**
 * اللغة من الطلب قبل أي رسم: `?lang=` في الرابط أوّلاً، ثم كعكة `kh_lang`.
 * فمن فتح `/auth?lang=en` يرى صفحةً إنجليزية من اليسار من أوّل بايت، والكعكة تُحفظ
 * معها فلا تضيع اللغة في التحويل التالي. ومسار `/en` اختصارٌ: يحفظ الإنجليزية ويعود إلى `/`.
 */
import { LOCALE_COOKIE, parseLocale, type Locale } from "@/lib/locale";

const LANG_RE = /^[a-z]{2,3}$/;

/** `?lang=` إن كان رمز لغةٍ سليماً، وإلّا لا شيء. */
export function langOfSearch(search: string | URLSearchParams | null | undefined): Locale | null {
  if (!search) return null;
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const raw = params.get("lang")?.trim().toLowerCase();
  return raw && LANG_RE.test(raw) ? raw : null;
}

/** اللغة المطلوبة: الرابط ثم الكعكة ثم العربية. */
export function localeOfRequest(url: string, cookieHeader: string | null | undefined): Locale {
  let fromUrl: Locale | null = null;
  try {
    fromUrl = langOfSearch(new URL(url, "https://local.invalid").searchParams);
  } catch {
    fromUrl = null;
  }
  return fromUrl ?? parseLocale(cookieHeader);
}

export function localeCookie(locale: Locale): string {
  return `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

/**
 * المسار الذي يقصده `/en` أو `/en/<path>` بعد نزع البادئة، أو لا شيء لغيرهما.
 * تُطوى الشرطات المائلة المتتالية في أوّله فلا يصير `/en//host` تحويلاً إلى موقعٍ آخر.
 */
export function stripEnPrefix(pathname: string): string | null {
  if (pathname !== "/en" && !pathname.startsWith("/en/")) return null;
  const rest = pathname.slice(3).replace(/^\/+/, "");
  return `/${rest}`;
}

/**
 * تحويل الخادم المبكّر: `/en` و`/en/<path>` إلى `/<path>` بالإنجليزية محفوظة، مع الاستعلام.
 * والوسم (`#`) لا يبلغ الخادم، والمتصفّح يُبقيه بنفسه حين يخلو عنوان التحويل منه.
 */
export function localeRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  const target = stripEnPrefix(url.pathname);
  if (target === null) return null;
  const params = new URLSearchParams(url.search);
  params.delete("lang");
  const qs = params.toString();
  return new Response(null, {
    status: 302,
    headers: { location: qs ? `${target}?${qs}` : target, "set-cookie": localeCookie("en") },
  });
}

/** `?lang=` يخالف الكعكة: تُحفظ اللغة الجديدة مع الاستجابة. */
export function localeCookieToSet(request: Request): string | null {
  const lang = langOfSearch(new URL(request.url).searchParams);
  if (!lang) return null;
  const stored = /(?:^|;\s*)kh_lang=([a-z]{2,3})(?:;|$)/.exec(request.headers.get("cookie") ?? "");
  return stored?.[1] === lang ? null : localeCookie(lang);
}
