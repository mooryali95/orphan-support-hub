import { describe, expect, it } from "vitest";

import {
  FUND_COPY,
  FUND_LEVELS,
  FUND_METHODS,
  levelOfTarget,
  parseAllocations,
  trailByKind,
  type FundAllocation,
} from "@/lib/fund-levels";

const row = (o: Partial<FundAllocation>): FundAllocation => ({
  id: "a",
  source_kind: "pledge",
  support_kind: "in_kind",
  level: "country",
  country: "LK",
  region: null,
  office: null,
  place: "Kandy",
  method: "in_kind",
  amount: 10,
  currency: "EUR",
  spent_on: "2026-12-01",
  ...o,
});

describe("fund levels", () => {
  it("names and explains every level and method in both languages", () => {
    for (const l of ["ar", "en"] as const) {
      for (const k of FUND_LEVELS) {
        expect(FUND_COPY[l].level[k]).toBeTruthy();
        expect(FUND_COPY[l].explain[k]).toBeTruthy();
      }
      for (const m of FUND_METHODS) expect(FUND_COPY[l].method[m]).toBeTruthy();
    }
    expect(FUND_COPY.ar.method.operating_costs).toBe("تكاليف التشغيل");
    expect(FUND_COPY.en.method.operating_costs).toBe("Operating costs");
    expect(FUND_COPY.ar.level.wamy_general).toBe("عامّ بتقدير الندوة");
  });

  it("derives the level from the target as the database does", () => {
    expect(levelOfTarget("orphan")).toBe("child");
    expect(levelOfTarget("region")).toBe("region");
    expect(levelOfTarget("country")).toBe("country");
    expect(levelOfTarget("nope")).toBeNull();
  });

  it("parses rows defensively and drops unknown methods", () => {
    const items = parseAllocations({
      items: [row({ amount: "12.5" as unknown as number }), { ...row({}), method: "bribe" }, null],
    });
    expect(items).toHaveLength(1);
    expect(items[0]!.amount).toBe(12.5);
    expect(parseAllocations(null)).toEqual([]);
    const leaked = parseAllocations({ items: [{ ...row({}), description: "free text" }] });
    expect(leaked[0]).not.toHaveProperty("description");
  });

  it("groups per kind, row by row, never summing or converting", () => {
    const rows = [
      row({ id: "1", currency: "EUR", amount: 10, spent_on: "2026-11-01" }),
      row({ id: "2", currency: "USD", amount: 20, spent_on: "2026-12-01" }),
      row({ id: "3", support_kind: "qualification", method: "operating_costs" }),
    ];
    const g = trailByKind(rows);
    expect(g.map((x) => x.kind)).toEqual(["qualification", "in_kind"]);
    const inKind = g.find((x) => x.kind === "in_kind")!;
    expect(inKind.rows.map((r) => [r.id, r.amount, r.currency])).toEqual([
      ["2", 20, "USD"],
      ["1", 10, "EUR"],
    ]);
    expect(trailByKind([])).toEqual([]);
  });
});
