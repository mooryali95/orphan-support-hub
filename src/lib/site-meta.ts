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

/**
 * The origin the server rendered into the page's canonical link, so client navigation keeps
 * the same origin as SSR (PUBLIC_BASE_URL) on preview or alternate hosts.
 */
let renderedOrigin: string | null | undefined;
export function originFromDocument(doc: Pick<Document, "querySelector">, fallback: string): string {
  const href = doc.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? null;
  return cleanOrigin(href) ?? fallback;
}

/** Server: PUBLIC_BASE_URL, else the request origin. Browser: the SSR origin, else its own. */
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
  .client(async () => {
    if (renderedOrigin === undefined) {
      renderedOrigin = originFromDocument(document, window.location.origin);
    }
    return renderedOrigin ?? window.location.origin;
  });

/**
 * Routes that set `robots: noindex` (locked by site-meta.test.ts against src/routes): they get
 * no canonical and no hreflang alternates, and neither does a 404.
 */
const NOINDEX_ROUTES = new Set([
  "/auth",
  "/sso",
  "/unsubscribe",
  "/claim",
  "/support_/thanks",
  "/vision/receipt/$id",
]);
export function isNoindexRoute(routeId: string): boolean {
  return (
    NOINDEX_ROUTES.has(routeId) ||
    routeId === "/try" ||
    routeId.startsWith("/try/") ||
    routeId === "/_authenticated" ||
    routeId.startsWith("/_authenticated/")
  );
}

/** The page URL for a locale: Arabic is the plain path, other locales add `?lang=`. */
export function localizedUrl(origin: string, pathname: string, locale: string): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return locale === "ar" ? `${origin}${path}` : `${origin}${path}?lang=${locale}`;
}

/**
 * canonical, og:url, og:image, twitter:image and hreflang alternates for one page. A page that
 * is not indexable (404 or noindex) keeps only the share image.
 */
export function pageUrlTags(origin: string, pathname: string, locale: string, indexable = true) {
  const canonical = localizedUrl(origin, pathname, locale);
  const image = `${origin}${OG_IMAGE_PATH}`;
  if (!indexable) {
    return {
      meta: [
        { property: "og:image", content: image },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { name: "twitter:image", content: image },
      ],
      links: [] as { rel: string; href: string; hrefLang?: string }[],
    };
  }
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
