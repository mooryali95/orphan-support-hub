import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { inFocus, onlyFocus } from "@/lib/focus-filter";

const FOCUS = ["LK", "PK", "TH", "SD", "SN"];

describe("focus countries in the real directory", () => {
  it("keeps only live_focus countries, by code", () => {
    expect(onlyFocus(["LK", "TD", "SN", "KE"], FOCUS, (v) => v)).toEqual(["LK", "SN"]);
    expect(inFocus("TD", FOCUS)).toBe(false);
    expect(inFocus(null, FOCUS)).toBe(false);
  });
  it("hides nothing before the focus migration is applied", () => {
    expect(onlyFocus(["TD"], [], (v) => v)).toEqual(["TD"]);
  });
  it("/orphans filters countries and rows through the focus list, with an h1 and a /try link", () => {
    const src = readFileSync("src/routes/orphans.index.tsx", "utf8");
    expect(src).toMatch(/getFocusCountries/);
    expect(src).toMatch(/onlyFocus\(/);
    expect(src).toMatch(/<h1/);
    expect(src).toMatch(/trialRoute\("\/try"\)/);
  });
  it("/dashboard sends signed out visitors to /auth before any trial redirect", () => {
    const src = readFileSync("src/routes/_authenticated/route.tsx", "utf8");
    expect(src.indexOf('to: "/auth"')).toBeGreaterThan(0);
    expect(src.indexOf('to: "/auth"')).toBeLessThan(src.indexOf("trialRoute("));
  });
});
