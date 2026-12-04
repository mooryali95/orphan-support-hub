import { describe, expect, it } from "vitest";

import {
  countKinds,
  filterRecord,
  groupByMonth,
  kindSummary,
  kindsPresent,
  mergeRecord,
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
