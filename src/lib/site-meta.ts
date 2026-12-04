import { createIsomorphicFn } from "@tanstack/react-start";

/** صورة المشاركة: علامة المنصّة على لوحٍ فاتح (public/brand/og-image.png). */
export const OG_IMAGE_PATH = "/brand/og-image.png";

/** Origin without a trailing slash, or null when the value is not an http(s) URL. */
export function cleanOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** The configured base URL first, then the request's own origin; "" when neither is usable. */
export function siteOriginOf(configured: string | null | undefined, requestUrl?: string): string {
  return cleanOrigin(configured) ?? cleanOrigin(requestUrl) ?? "";
}

/** Server: PUBLIC_BASE_URL, else the request origin. Browser: its own origin. */
export const readSiteOrigin = createIsomorphicFn()
  .server(async () => {
    const [{ appBaseUrl }, { getRequest }] = await Promise.all([
      import("@/lib/env.server"),
      import("@tanstack/react-start/server"),
    ]);
    let configured: string | null = null;
    try {
      configured = appBaseUrl();
    } catch {
      configured = null;
    }
    return siteOriginOf(configured, getRequest().url);
  })
  .client(async () => window.location.origin);

/** The page URL for a locale: Arabic is the plain path, other locales add `?lang=`. */
export function localizedUrl(origin: string, pathname: string, locale: string): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return locale === "ar" ? `${origin}${path}` : `${origin}${path}?lang=${locale}`;
}

/** canonical, og:url, og:image, twitter:image and hreflang alternates for one page. */
export function pageUrlTags(origin: string, pathname: string, locale: string) {
  const canonical = localizedUrl(origin, pathname, locale);
  const image = `${origin}${OG_IMAGE_PATH}`;
  return {
    meta: [
      { property: "og:url", content: canonical },
      { property: "og:image", content: image },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:image", content: image },
    ],
    links: [
      { rel: "canonical", href: canonical },
      { rel: "alternate", hrefLang: "ar", href: localizedUrl(origin, pathname, "ar") },
      { rel: "alternate", hrefLang: "en", href: localizedUrl(origin, pathname, "en") },
      { rel: "alternate", hrefLang: "x-default", href: localizedUrl(origin, pathname, "ar") },
    ],
  };
}

/** robots.txt with an absolute Sitemap line. */
export function robotsTxt(origin: string): string {
  return [
    "User-agent: *",
    "Allow: /",
    "",
    "Disallow: /dashboard",
    "Disallow: /admin",
    "Disallow: /org$",
    "Disallow: /org/",
    "Disallow: /guardian",
    "Disallow: /auth",
    "Disallow: /api/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
}
