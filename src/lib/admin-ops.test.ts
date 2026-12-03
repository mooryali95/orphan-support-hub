import { describe, expect, it } from "vitest";

import { isSeedSource, parseCountryList, splitFxRates } from "@/lib/admin-ops";

describe("parseCountryList", () => {
  it("normalises, dedupes and drops the source scope", () => {
    expect(parseCountryList("lk, PK ،TH lk EG", "EG")).toEqual({
      codes: ["LK", "PK", "TH"],
      bad: ["EG"],
    });
  });
  it("rejects DEFAULT and malformed codes", () => {
    expect(parseCountryList("DEFAULT x1 SN", "DEFAULT").bad).toEqual(["DEFAULT", "X1"]);
  });
});

describe("splitFxRates", () => {
  it("keeps the seeded row apart so the empty state shows", () => {
    const rows = [
      { source: "seed:indicative", seed: true },
      { source: "نشرة البنك المركزي", seed: false },
    ];
    expect(splitFxRates(rows).real).toHaveLength(1);
    expect(splitFxRates([rows[0]!]).real).toHaveLength(0);
  });
  it("falls back to the source prefix when the flag is absent", () => {
    expect(isSeedSource("SEED:x")).toBe(true);
    expect(splitFxRates([{ source: "seed:indicative" }]).seed).toHaveLength(1);
  });
});
