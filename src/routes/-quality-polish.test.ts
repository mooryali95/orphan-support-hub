import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("sprint 5 quality polish", () => {
  it("Q1: the claim page tells a network failure apart from an invalid link and retries", () => {
    const src = read("./claim.tsx");
    expect(src).toContain("data-claim-failed");
    expect(src).toContain("تعذّر فتح الإيصال");
    expect(src).toMatch(/\.catch\(\(\) => live && setState\("failed"\)\)/);
    // the token is kept in memory so a retry works after the fragment is cleared
    expect(src).toContain("token.current = tokenFromHash");
    expect(src).not.toContain("setBad(true)");
  });

  it("Q2: the thanks page offers a check-again button instead of asking for a refresh", () => {
    const src = read("./support_.thanks.tsx");
    expect(src).toContain("data-thanks-check-again");
    expect(src).toContain("[token, load, round]");
    expect(src).not.toContain("وحدّثها بعد قليل");
    expect(src).not.toContain("refresh it shortly");
  });
});
