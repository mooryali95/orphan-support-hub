import { describe, expect, it } from "vitest";

import { isSupporterPath } from "@/lib/try-roles";

describe("sponsor step rail", () => {
  it("shows on supporter routes", () => {
    for (const p of ["/try", "/try/", "/try/support", "/try/pay", "/try/impact", "/try/try-01"])
      expect(isSupporterPath(p)).toBe(true);
  });
  it("never shows on staff screens or real pages", () => {
    for (const p of [
      "/try/admin",
      "/try/office",
      "/try/supervisor",
      "/try/protection",
      "/try/accountant",
      "/try/country",
      "/try/workspaces",
      "/try/org",
      "/try/cycle",
      "/try/translate/en",
      "/dashboard",
      "/orphans",
    ])
      expect(isSupporterPath(p)).toBe(false);
  });
});
