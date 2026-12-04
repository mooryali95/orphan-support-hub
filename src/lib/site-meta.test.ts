import { describe, expect, it } from "vitest";
import { pageUrlTags, robotsTxt, siteOriginOf } from "./site-meta";

describe("site meta", () => {
  it("prefers the configured base URL, then the request origin", () => {
    expect(siteOriginOf("https://kahatayn.org/", "http://internal:3000/x")).toBe(
      "https://kahatayn.org",
    );
    expect(siteOriginOf(null, "https://preview.test/sitemap.xml")).toBe("https://preview.test");
    expect(siteOriginOf("javascript:alert(1)", undefined)).toBe("");
  });
  it("gives canonical, og:url, og:image and hreflang per page", () => {
    const t = pageUrlTags("https://k.org", "/orphans", "en");
    expect(t.links).toContainEqual({ rel: "canonical", href: "https://k.org/orphans?lang=en" });
    expect(t.links).toContainEqual({
      rel: "alternate",
      hrefLang: "ar",
      href: "https://k.org/orphans",
    });
    expect(t.links).toContainEqual({
      rel: "alternate",
      hrefLang: "x-default",
      href: "https://k.org/orphans",
    });
    expect(t.meta).toContainEqual({ property: "og:url", content: "https://k.org/orphans?lang=en" });
    expect(t.meta).toContainEqual({
      name: "twitter:image",
      content: "https://k.org/brand/og-image.png",
    });
  });
  it("robots names an absolute sitemap and keeps the private paths out", () => {
    const r = robotsTxt("https://k.org");
    expect(r).toContain("Sitemap: https://k.org/sitemap.xml");
    expect(r).toContain("Disallow: /admin");
    expect(r).toContain("Disallow: /api/");
  });
});
