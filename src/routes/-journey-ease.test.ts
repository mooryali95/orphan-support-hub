import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { STEP_ROUTES } from "./how-it-works";
import { LEVELS } from "@/components/orphans/VerificationBadge";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("journey ease", () => {
  it("three steps link to real routes, never the trial", () => {
    expect(STEP_ROUTES).toEqual(["/orphans", "/support", "/dashboard"]);
    expect(read("./how-it-works.tsx")).toContain("كيف أكفل في ثلاث خطوات");
  });

  it("the seal explains all three levels and never claims an outside audit", () => {
    expect(LEVELS.map(([l]) => l)).toEqual(["two_sources", "primary_source", "under_review"]);
    const src = read("../components/orphans/VerificationBadge.tsx");
    expect(src).toContain("ليس تدقيقاً خارجياً");
    expect(src).toContain("data-seal-levels");
  });

  it("the child sheet stays monthly by default with other options folded", () => {
    const src = read("./orphans.$orphanId.tsx");
    expect(src).toMatch(/useState<"monthly" \| "one_time">\("monthly"\)/);
    expect(src).toContain("data-more-options");
    expect(src).toContain("sheetPayCurrency(payOptions, chosenCurrency)");
  });

  it("the way out of «اليوم» to a general programme is a full touch target", () => {
    const link = read("../components/sponsorship/SponsorToday.tsx").match(
      /<Link[^>]*to="\/support"[^>]*>\s*\{c\.general\}/,
    )?.[0];
    expect(link).toMatch(/\binline-flex min-h-11 items-center\b/);
  });

  it("the thanks page offers saving to an account in two steps on the existing claim", () => {
    const src = read("./support_.thanks.tsx");
    expect(src).toContain("احفظ دعمك في حسابك");
    expect(src).toContain("data-claim-steps");
    expect(src).toContain("verifyGuestClaimCode");
  });
});
