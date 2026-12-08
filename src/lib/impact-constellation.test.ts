import { describe, expect, it } from "vitest";

import {
  buildConstellation,
  freshStarIds,
  monthRuns,
  provenMonths,
  skySpan,
} from "@/lib/impact-constellation";
import type { LedgerMonth, SponsorshipLedger } from "@/lib/ledger.functions";
import type { InKindImpact, QualificationImpact } from "@/lib/support-impact";

const month = (m: string, over: Partial<LedgerMonth> = {}): LedgerMonth => ({
  month: `${m}-01`,
  upcoming: false,
  due: 50,
  paid: 50,
  payment_status: "paid",
  delivery_status: null,
  delivered_at: null,
  receipt: `R-${m}`,
  ...over,
});

const ledger = (status: string, months: LedgerMonth[], id = "sp1"): SponsorshipLedger => ({
  sponsorship: {
    id,
    amount: 50,
    currency: "USD",
    status,
    type: "monthly",
    started_at: "2026-01-05T00:00:00Z",
    next_charge_at: null,
    is_anonymous: false,
    message: null,
    message_status: "none",
    created_at: "2026-01-01T00:00:00Z",
  },
  orphan: {
    id: "o1",
    code: "K-1",
    display_name: "Amina",
    country: "Senegal",
    country_code: "SN",
    age_band: "6-9",
  },
  months,
  totals: { paid: 0, months_paid: 0, months_delivered: 0 },
});

const base = {
  scope: "country" as const,
  amount: 999,
  currency: "EGP",
  months: 1,
};
const qual: QualificationImpact = {
  ...base,
  id: "p1",
  kind: "qualification",
  label: "Pakistan",
  place: "Pakistan",
  at: "2026-03-02T00:00:00Z",
  journey: null,
  area: {
    enrolled: null,
    started: null,
    completed: null,
    sessionsPlanned: 4,
    sessionsHeld: 1,
    traits: null,
  },
} as unknown as QualificationImpact;
const kind: InKindImpact = {
  ...base,
  id: "p2",
  kind: "in_kind",
  scope: "orphan",
  label: "Secret Child",
  place: "Sudan",
  at: "2026-02-10T00:00:00Z",
  deliveries: [{ id: "d1", month: "2026-03", stage: "delivered", documented: true }],
};

describe("impact constellation model", () => {
  it("draws one star per support of each kind, oldest first, with no amount", () => {
    const stars = buildConstellation({
      ledgers: [ledger("active", [month("2026-01")])],
      qualification: [qual],
      inKind: [kind],
    });
    expect(stars.map((s) => s.kind)).toEqual(["sponsorship", "in_kind", "qualification"]);
    expect(JSON.stringify(stars)).not.toMatch(/amount|currency|999|EGP/);
  });

  it("puts a dot on each month with a receipt or delivery document only", () => {
    const l = ledger("active", [
      month("2026-01"),
      month("2026-02", { receipt: null, delivery_status: "delivered" }),
      month("2026-03", { receipt: null }),
      month("2026-04", { payment_status: "refunded" }),
      month("2026-05", { upcoming: true }),
    ]);
    expect(provenMonths(l).map((d) => d.month)).toEqual(["2026-01", "2026-02"]);
    expect(provenMonths(l)[1]!.delivered).toBe(true);
  });

  it("breaks the line where a month is missing", () => {
    const l = ledger("active", [month("2026-01"), month("2026-02"), month("2026-04")]);
    const runs = monthRuns(provenMonths(l));
    expect(runs.map((r) => r.map((d) => d.month))).toEqual([["2026-01", "2026-02"], ["2026-04"]]);
    // a year boundary is continuous
    expect(
      monthRuns(provenMonths(ledger("active", [month("2025-12"), month("2026-01")]))),
    ).toHaveLength(1);
  });

  it("names the child only to the authorized sponsor, and never a pledged child", () => {
    const shown = buildConstellation({
      ledgers: [ledger("active", [])],
      qualification: [],
      inKind: [kind],
    });
    expect(shown[0]!.childName).toBe("Amina");
    const pending = buildConstellation({
      ledgers: [ledger("pending_payment", []), ledger("cancelled", [], "sp2")],
      qualification: [],
      inKind: [kind],
    });
    expect(pending.every((s) => s.childName === null)).toBe(true);
    expect(JSON.stringify(pending)).not.toContain("Amina");
    expect(JSON.stringify(pending)).not.toContain("Secret Child");
  });

  it("brightens with proven months and adds a halo only for a later report in the same country", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      month(`2026-${String(i + 1).padStart(2, "0")}`),
    );
    const [bright] = buildConstellation({
      ledgers: [ledger("active", many)],
      qualification: [],
      inKind: [],
      reports: [{ code: "SN", names: ["السنغال", "senegal"], month: "2026-06" }],
    });
    expect(bright!.glow).toBe(1);
    expect(bright!.halo).toBe(true);
    const [dim] = buildConstellation({
      ledgers: [ledger("active", [])],
      qualification: [],
      inKind: [],
      reports: [{ code: "SN", names: ["Senegal"], month: "2025-06" }],
    });
    expect(dim!.glow).toBe(0.4);
    expect(dim!.halo).toBe(false);
  });

  it("spans from the first star to the last proven month", () => {
    const stars = buildConstellation({
      ledgers: [ledger("active", [month("2026-01"), month("2026-07")])],
      qualification: [qual],
      inKind: [],
    });
    expect(skySpan(stars)).toEqual({ from: "2026-01", to: "2026-07" });
    expect(skySpan([])).toBeNull();
  });

  it("matches a report on the record's country code only, never on a name", () => {
    const reports = [{ code: "SN", names: ["السنغال"], month: "2026-01" }];
    const base = ledger("active", []);
    const as = (country: string, country_code: string | null) =>
      buildConstellation({
        ledgers: [{ ...base, orphan: { ...base.orphan, country, country_code } }],
        qualification: [],
        inKind: [],
        reports,
      })[0]!.halo;
    expect(as("Egypt", "SN")).toBe(true);
    expect(as("sn", null)).toBe(true);
    // a name that reads like the report's country never decides it
    expect(as("السنغال", null)).toBe(false);
    expect(as("السنغال", "EG")).toBe(false);
    expect(as("SD", null)).toBe(false);
  });

  it("puts a pledge's halo on its own country code, not on its label or place", () => {
    const reports = [{ code: "EG", names: ["مصر"], month: "2026-06" }];
    const pledge = (countryCode: string | null) =>
      buildConstellation({
        ledgers: [],
        qualification: [],
        inKind: [{ ...kind, place: "مصر", countryCode }],
        reports,
      })[0]!;
    expect(pledge("EG").halo).toBe(true);
    expect(pledge("EG").countryCode).toBe("EG");
    expect(pledge(null).halo).toBe(false);
    expect(pledge("AL").halo).toBe(false);
  });

  it("marks a star new only against an earlier visit's snapshot", () => {
    const rows: Parameters<typeof freshStarIds>[0] = [
      { id: "a:2026-01", reached: 3, issue: false, upcoming: false },
      { id: "a:2026-02", reached: 2, issue: false, upcoming: false },
      { id: "b:2026-02", reached: 2, issue: false, upcoming: false },
      { id: "c:2026-02", reached: 2, issue: true, upcoming: false },
    ];
    expect(freshStarIds(rows, null)).toEqual([]);
    expect(freshStarIds(rows, { "a:2026-01": 3, "a:2026-02": 2, "c:2026-02": 0 })).toEqual(["s-b"]);
    expect(
      freshStarIds(rows, { "a:2026-01": 3, "a:2026-02": 1, "b:2026-02": 2, "c:2026-02": 0 }),
    ).toEqual(["s-a"]);
  });
});
