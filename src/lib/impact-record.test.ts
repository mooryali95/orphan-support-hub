import { describe, expect, it } from "vitest";

import {
  countKinds,
  filterRecord,
  groupByMonth,
  kindSummary,
  kindsPresent,
  mergeRecord,
  pickRecord,
  showKindFilter,
  supportRecord,
  type KindRow,
} from "@/lib/impact-record";
import type { InKindImpact, QualificationImpact } from "@/lib/support-impact";

const row = (id: string, kind: KindRow["kind"], at: string): KindRow => ({
  id,
  kind,
  at,
  month: at.slice(0, 7),
});

const card = {
  scope: "orphan" as const,
  label: "سارة",
  place: null,
  amount: 25,
  currency: "EUR",
  at: "2026-08-01T00:00:00.000Z",
  months: 3,
};
const qual: QualificationImpact = {
  ...card,
  id: "q1",
  kind: "qualification",
  journey: {
    program: "برنامج",
    trait: null,
    sessionsPlanned: 12,
    sessionsHeld: 4,
    hasSupervisor: true,
    hasConsent: true,
    measuredBefore: true,
    measuredAfter: false,
  },
};
const inKind = (stages: Array<"recorded" | "preparing" | "delivered">): InKindImpact => ({
  ...card,
  id: "k1",
  kind: "in_kind",
  scope: "region",
  deliveries: stages.map((stage, i) => ({
    id: `d${i}`,
    month: `2026-0${8 + i}`,
    stage,
    documented: stage === "delivered",
  })),
});

describe("mergeRecord", () => {
  it("makes one chronological record across kinds, newest first", () => {
    const out = mergeRecord([
      [row("a", "sponsorship", "2026-09-03"), row("b", "sponsorship", "2026-11-03")],
      [row("c", "in_kind", "2026-10-01"), row("d", "qualification", "2026-12-01")],
    ]);
    expect(out.map((r) => r.id)).toEqual(["d", "b", "c", "a"]);
  });
  it("orders ties by id, so the record is stable", () => {
    const out = mergeRecord([
      [row("z", "in_kind", "2026-10-01")],
      [row("y", "sponsorship", "2026-10-01")],
    ]);
    expect(out.map((r) => r.id)).toEqual(["y", "z"]);
  });
});

describe("filterRecord and counts", () => {
  const rows = [
    row("a", "sponsorship", "2026-11-03"),
    row("b", "in_kind", "2026-10-01"),
    row("c", "in_kind", "2026-09-01"),
  ];
  it("counts each kind and lists only those present, in fixed order", () => {
    const n = countKinds(rows);
    expect(n).toEqual({ sponsorship: 1, qualification: 0, in_kind: 2 });
    expect(kindsPresent(n)).toEqual(["sponsorship", "in_kind"]);
    expect(showKindFilter(n)).toBe(true);
    expect(showKindFilter(countKinds(rows.slice(1)))).toBe(false);
  });
  it("keeps all rows for «all» and narrows to one kind otherwise", () => {
    expect(filterRecord(rows, "all")).toHaveLength(3);
    expect(filterRecord(rows, "in_kind").map((r) => r.id)).toEqual(["b", "c"]);
  });
  it("falls back to all when the chosen kind has no row", () => {
    expect(filterRecord(rows, "qualification")).toHaveLength(3);
  });
  it("groups consecutive rows under their month", () => {
    const g = groupByMonth([
      row("a", "in_kind", "2026-10-02"),
      row("b", "sponsorship", "2026-10-01"),
      row("c", "in_kind", "2026-09-01"),
    ]);
    expect(g.map((x) => [x.month, x.rows.length])).toEqual([
      ["2026-10", 2],
      ["2026-09", 1],
    ]);
  });
});

describe("supportRecord", () => {
  it("gives a programme one row of measured progress and each delivery month its stage", () => {
    const out = supportRecord([qual], [inKind(["delivered", "preparing"])]);
    const q = out.find((r) => r.kind === "qualification");
    expect(q).toMatchObject({ pledgeId: "q1", stage: "sessions", held: 4, planned: 12 });
    expect(q?.month).toBe("2026-10");
    const k = out.filter((r) => r.kind === "in_kind");
    expect(k.map((r) => (r.kind === "in_kind" ? r.reached : 0))).toEqual([3, 2]);
    expect(k.some((r) => "once" in r)).toBe(false);
  });
  it("marks a one-off payment's rows, so the record says paid and not pledged", () => {
    const out = supportRecord([], [{ ...inKind(["recorded"]), once: true }]);
    expect(out[0]).toMatchObject({ kind: "in_kind", reached: 1, once: true });
  });
});

describe("kindSummary", () => {
  it("names only the kinds the donor has, never summing across them", () => {
    expect(
      kindSummary({
        sponsored: 1,
        qualification: [qual],
        inKind: [inKind(["delivered", "delivered"])],
      }),
    ).toEqual([
      { kind: "sponsorship", n: 1 },
      { kind: "qualification", n: 1 },
      { kind: "in_kind", n: 2, unit: "delivery" },
    ]);
  });
  it("counts in-kind pledges in preparation when nothing is delivered yet", () => {
    expect(
      kindSummary({ sponsored: 0, qualification: [], inKind: [inKind(["recorded"])] }),
    ).toEqual([{ kind: "in_kind", n: 1, unit: "pledge" }]);
  });
});

describe("pickRecord", () => {
  const row = (id: string, kind: "sponsorship" | "qualification" | "in_kind", at: string) => ({
    id,
    kind,
    at,
    month: at.slice(0, 7),
  });
  // ten sponsorship months newer than four in-kind delivery months and one programme
  const spons = Array.from({ length: 10 }, (_, i) =>
    row(`s${i}`, "sponsorship", `2026-${String(12 - i).padStart(2, "0")}-15`),
  );
  const kind = ["2026-02-01", "2026-01-01", "2025-12-01", "2025-11-01"].map((at, i) =>
    row(`k${i}`, "in_kind", at),
  );
  const q = [row("q0", "qualification", "2025-10-01")];
  const merged = mergeRecord([spons, kind, q]);

  it("keeps the newest row of every kind within the limit, chronologically", () => {
    const { rows, hidden } = pickRecord(merged, "all");
    expect(rows).toHaveLength(8);
    expect(rows.map((r) => r.id)).toContain("k0");
    expect(rows.map((r) => r.id)).toContain("q0");
    expect(rows.filter((r) => r.kind === "sponsorship")).toHaveLength(6);
    const ats = rows.map((r) => r.at);
    expect(ats).toEqual([...ats].sort().reverse());
    expect(hidden).toEqual({ sponsorship: 4, qualification: 0, in_kind: 3 });
  });

  it("shows everything when fewer rows than the limit exist", () => {
    const { rows, hidden } = pickRecord(merged.slice(0, 5), "all");
    expect(rows).toHaveLength(5);
    expect(hidden).toEqual({ sponsorship: 0, qualification: 0, in_kind: 0 });
  });

  it("a kind filter shows that kind's newest rows", () => {
    const { rows, hidden } = pickRecord(merged, "in_kind");
    expect(rows.map((r) => r.id)).toEqual(["k0", "k1", "k2", "k3"]);
    expect(hidden.in_kind).toBe(0);
    expect(pickRecord(merged, "sponsorship").hidden.sponsorship).toBe(2);
  });
});
