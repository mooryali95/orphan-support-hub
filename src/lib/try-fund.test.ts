import { describe, expect, it } from "vitest";

import { sampleAllocations, tryFundOffice } from "@/lib/try-fund";
import type { TryPledge } from "@/lib/try-support";

describe("trial fund sample", () => {
  const pledge = (o: Partial<TryPledge>): TryPledge => ({
    id: "DEMO-PLG-1",
    kind: "in_kind",
    scope: "country",
    target: "LK",
    co: "LK",
    amount: 100,
    currency: "LKR",
    at: "2026-12-01T00:00:00.000Z",
    ...o,
  });

  it("keeps each pledge's currency and country, labels operating costs, no sums", () => {
    const rows = sampleAllocations([
      pledge({ level: "wamy_general" }),
      pledge({ id: "DEMO-PLG-2", kind: "qualification", currency: "EUR", co: "SN", target: "SN" }),
    ]);
    for (const r of rows) {
      expect(r.currency).toBe(r.id.includes("PLG-2") ? "EUR" : "LKR");
      expect(r.country).toBe(r.id.includes("PLG-2") ? "SN" : "LK");
      expect(r.amount).toBeLessThanOrEqual(100);
    }
    expect(rows.filter((r) => r.method === "operating_costs")).toHaveLength(1);
    expect(rows[0]!.level).toBe("wamy_general");
    for (const r of rows) {
      expect(r).not.toHaveProperty("description");
      expect(r.place).toBe(r.office ?? (r.country === "SN" ? "السنغال" : "سريلانكا"));
    }
    expect(tryFundOffice("LK").id).toBe("try-office-LK");
  });
});
