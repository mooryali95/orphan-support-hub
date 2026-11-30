import { describe, expect, it } from "vitest";

import type { SponsorshipLedger } from "@/lib/ledger.functions";
import { letterFor, letterSealed, momentsFor, presentMoment } from "@/lib/moments";

function ledger(started: string, months: Array<[string, boolean]>): SponsorshipLedger {
  return {
    sponsorship: {
      id: "s1",
      amount: 50,
      currency: "SAR",
      status: "active",
      type: "monthly",
      started_at: started,
      next_charge_at: null,
      is_anonymous: false,
      message: null,
      message_status: "none",
      created_at: started,
    },
    orphan: { id: "o1", code: "LK-1", display_name: "Amal", country: "LK", age_band: "6-9" },
    months: months.map(([month, delivered]) => ({
      month,
      upcoming: false,
      due: 50,
      paid: 50,
      payment_status: "paid",
      delivery_status: delivered ? "delivered" : "scheduled",
      delivered_at: delivered ? `${month}-20T00:00:00Z` : null,
      receipt: "abc",
    })),
    totals: { paid: 50 * months.length, months_paid: months.length, months_delivered: 0 },
  } as SponsorshipLedger;
}

const now = new Date("2026-11-30T12:00:00Z");

describe("celebration moments", () => {
  it("first sponsorship only on the first paid month", () => {
    const m = momentsFor([ledger("2026-11-02", [["2026-11", false]])], now);
    expect(m.map((x) => x.kind)).toEqual(["first_sponsorship"]);
  });

  it("anniversary after twelve paid months, weightiest first", () => {
    const months: Array<[string, boolean]> = [];
    for (let i = 0; i <= 12; i++) {
      const d = new Date(Date.UTC(2025, 10 + i, 1)).toISOString().slice(0, 7);
      months.push([d, d === "2026-11"]);
    }
    const m = momentsFor([ledger("2025-11-02", months)], now);
    expect(m.map((x) => x.kind)).toEqual(["anniversary", "monthly_letter"]);
    expect(m[0]!.years).toBe(1);
  });

  it("no moments for cancelled sponsorships", () => {
    const l = ledger("2026-11-02", [["2026-11", true]]);
    l.sponsorship.status = "cancelled";
    expect(momentsFor([l], now)).toEqual([]);
  });

  it("never seals a sample and honours reduced motion", () => {
    expect(presentMoment("anniversary", { sample: true, reducedMotion: false })).toMatchObject({
      seal: false,
      sampleChip: true,
      grand: true,
    });
    expect(presentMoment("anniversary", { sample: false, reducedMotion: true })).toMatchObject({
      seal: true,
      animate: false,
      grand: false,
    });
  });
});

describe("monthly letter", () => {
  it("seals only a real delivered letter", () => {
    const l = ledger("2026-10-01", [["2026-11", true]]);
    const letter = letterFor(l, "2026-11");
    expect(letter?.delivered).toBe(true);
    expect(letterSealed(letter, false)).toBe(true);
    expect(letterSealed(letter, true)).toBe(false);
    expect(letterSealed(null, false)).toBe(false);
    expect(
      letterSealed(letterFor(ledger("2026-10-01", [["2026-11", false]]), "2026-11"), false),
    ).toBe(false);
  });

  it("returns null for an empty month", () => {
    expect(letterFor(ledger("2026-10-01", [["2026-11", true]]), "2026-09")).toBeNull();
  });
});
