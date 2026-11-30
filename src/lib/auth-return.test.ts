import { describe, expect, it } from "vitest";

import { authSearchFor, safeReturnTo } from "@/lib/auth-return";
import {
  langOfSearch,
  localeCookieToSet,
  localeOfRequest,
  localeRedirect,
} from "@/lib/locale-request";

describe("safeReturnTo", () => {
  it("keeps same-origin paths with query and hash", () => {
    expect(safeReturnTo("/dashboard?lang=en#x")).toBe("/dashboard?lang=en#x");
  });
  it.each([
    undefined,
    "",
    "https://evil.example/",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "/a\nb",
  ])("rejects %s", (v) => {
    expect(safeReturnTo(v)).toBe("/today");
  });
});

describe("authSearchFor", () => {
  it("carries returnTo and lang from the blocked URL", () => {
    expect(authSearchFor("/dashboard?lang=en")).toEqual({
      returnTo: "/dashboard?lang=en",
      lang: "en",
    });
  });
  it("omits lang when the URL has none", () => {
    expect(authSearchFor("/dashboard")).toEqual({ returnTo: "/dashboard" });
  });
  it("drops a malformed lang", () => {
    expect(authSearchFor("/dashboard?lang=<x>")).toEqual({ returnTo: "/dashboard?lang=%3Cx%3E" });
  });
});

describe("locale from request", () => {
  it("prefers ?lang= over the cookie", () => {
    expect(localeOfRequest("https://h/auth?lang=en", "kh_lang=ar")).toBe("en");
  });
  it("falls back to the cookie, then Arabic", () => {
    expect(localeOfRequest("https://h/auth", "kh_lang=en")).toBe("en");
    expect(localeOfRequest("https://h/auth", "")).toBe("ar");
  });
  it("validates lang", () => {
    expect(langOfSearch("lang=EN")).toBe("en");
    expect(langOfSearch("lang=english")).toBeNull();
  });
  it("stores ?lang= when it differs from the cookie", () => {
    const r = new Request("https://h/auth?lang=en", { headers: { cookie: "kh_lang=ar" } });
    expect(localeCookieToSet(r)).toMatch(/^kh_lang=en; Path=\//);
    const same = new Request("https://h/auth?lang=en", { headers: { cookie: "kh_lang=en" } });
    expect(localeCookieToSet(same)).toBeNull();
  });
  it("redirects /en to / with the English cookie", () => {
    const res = localeRedirect(new Request("https://h/en?x=1"));
    expect(res?.status).toBe(302);
    expect(res?.headers.get("location")).toBe("/?x=1");
    expect(res?.headers.get("set-cookie")).toMatch(/^kh_lang=en;/);
    expect(localeRedirect(new Request("https://h/entry"))).toBeNull();
  });
  it.each([
    ["https://h/en/try", "/try"],
    ["https://h/en/hall", "/hall"],
    ["https://h/en/try/admin?tab=2&lang=ar", "/try/admin?tab=2"],
    ["https://h/en/", "/"],
    ["https://h/en//evil.example/x", "/evil.example/x"],
  ])("redirects %s to %s in English", (from, to) => {
    const res = localeRedirect(new Request(from));
    expect(res?.status).toBe(302);
    expect(res?.headers.get("location")).toBe(to);
    expect(res?.headers.get("set-cookie")).toMatch(/^kh_lang=en;/);
  });
  it("leaves the hash to the browser (never in the redirect target)", () => {
    const res = localeRedirect(new Request("https://h/en/hall?a=1#map"));
    expect(res?.headers.get("location")).toBe("/hall?a=1");
  });
});
