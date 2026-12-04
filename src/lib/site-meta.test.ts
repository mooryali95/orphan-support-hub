import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  isNoindexRoute,
  originFromDocument,
  pageUrlTags,
  robotsTxt,
  siteOriginOf,
} from "./site-meta";

const ROUTES = join(__dirname, "../routes");
function routeIdOf(file: string): string {
  const name = file.replace(/\.tsx$/, "").replace(/\[\.\]/g, "~DOT~");
  const id = "/" + name.replace(/\./g, "/").replace(/~DOT~/g, ".");
  return id.replace(/\/index$/, "/").replace(/(.)\/$/, "$1");
}
function routeFiles(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? routeFiles(join(dir, e.name), `${prefix}${e.name}/`)
      : e.name.endsWith(".tsx")
        ? [`${prefix}${e.name}`]
        : [],
  );
}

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
  it("a 404 or noindex page carries no canonical and no hreflang", () => {
    const t = pageUrlTags("https://k.org", "/missing", "ar", false);
    expect(t.links).toEqual([]);
    expect(t.meta.some((m) => "property" in m && m.property === "og:url")).toBe(false);
  });
  it("every route that sets noindex is known as noindex", () => {
    const noindex = routeFiles(ROUTES).filter((f) =>
      readFileSync(join(ROUTES, f), "utf8").includes('content: "noindex'),
    );
    expect(noindex.length).toBeGreaterThan(5);
    for (const f of noindex) expect([f, isNoindexRoute(routeIdOf(f))]).toEqual([f, true]);
    expect(isNoindexRoute("/orphans")).toBe(false);
    expect(isNoindexRoute("/trust")).toBe(false);
  });
  it("the browser keeps the origin the server rendered", () => {
    const doc = {
      querySelector: () => ({ getAttribute: () => "https://kahatayn.org/orphans?lang=en" }),
    } as unknown as Document;
    expect(originFromDocument(doc, "https://preview.test")).toBe("https://kahatayn.org");
    const none = { querySelector: () => null } as unknown as Document;
    expect(originFromDocument(none, "https://preview.test")).toBe("https://preview.test");
  });
  it("robots names an absolute sitemap and keeps the private paths out", () => {
    const r = robotsTxt("https://k.org");
    expect(r).toContain("Sitemap: https://k.org/sitemap.xml");
    expect(r).toContain("Disallow: /admin");
    expect(r).toContain("Disallow: /api/");
  });
});
