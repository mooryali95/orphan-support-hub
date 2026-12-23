import { describe, expect, it } from "vitest";

import {
  canCommit,
  changedGroups,
  detailPairs,
  needsTypedConfirm,
  parseAuditFilters,
  reachableModes,
  sinceOf,
  type SourcePreview,
} from "./governance";

const preview = (over: Partial<SourcePreview> = {}): SourcePreview => ({
  ok: true,
  from: "shadow",
  to: "active",
  step: "ok",
  files: 10,
  without_office: 2,
  totals: { disagreements: 1, holds: 1, updates: 3, children: 4 },
  groups: {
    current: {
      owner_was: "wamy",
      owner_to: "office",
      verifier_to: "wamy",
      disagreements: 0,
      holds: 0,
      updates: 3,
    },
    identity: {
      owner_was: "wamy",
      owner_to: "wamy",
      verifier_to: "office",
      disagreements: 0,
      holds: 0,
      updates: 0,
    },
  },
  ...over,
});

describe("activation steps", () => {
  it("moves one step up and any step down", () => {
    expect(reachableModes("none")).toEqual(["none", "shadow"]);
    expect(reachableModes("shadow")).toEqual(["none", "shadow", "active"]);
    expect(reachableModes("active")).toEqual(["none", "shadow", "active"]);
  });

  it("asks for the typed country code only when activating", () => {
    expect(needsTypedConfirm("shadow", "active")).toBe(true);
    expect(needsTypedConfirm("active", "active")).toBe(false);
    expect(needsTypedConfirm("none", "shadow")).toBe(false);
  });

  it("commits only after a matching simulation", () => {
    expect(canCommit(null, "active", "SN", "SN")).toBe(false);
    expect(canCommit(preview({ to: "shadow" }), "active", "SN", "SN")).toBe(false);
    expect(canCommit(preview({ step: "shadow_first" }), "active", "SN", "SN")).toBe(false);
    expect(canCommit(preview(), "active", "", "SN")).toBe(false);
    expect(canCommit(preview(), "active", " sn ", "SN")).toBe(true);
    expect(canCommit(preview({ from: "none", to: "shadow" }), "shadow", "", "SN")).toBe(true);
  });

  it("lists only groups where something changes", () => {
    expect(changedGroups(preview()).map(([g]) => g)).toEqual(["current"]);
  });
});

describe("audit filters", () => {
  it("drops values that do not match their shape", () => {
    expect(
      parseAuditFilters({
        action: "country_source_mode",
        entity: "x; drop",
        country: "sn",
        days: "7",
      }),
    ).toEqual({ action: "country_source_mode", entity: null, country: null, days: 7 });
    expect(parseAuditFilters({ days: "5", country: "SN" })).toEqual({
      action: null,
      entity: null,
      country: "SN",
      days: null,
    });
  });

  it("keeps an action written with a dot, so the filter does filter", () => {
    expect(parseAuditFilters({ action: "disbursement.created" }).action).toBe(
      "disbursement.created",
    );
    for (const bad of ["a.b", "disbursement.", ".created", "a_b.c_d.e_f", "x; drop"])
      expect(parseAuditFilters({ action: bad }).action).toBeNull();
  });

  it("turns days into a start time", () => {
    expect(sinceOf(null, 0)).toBeNull();
    expect(sinceOf(1, 86_400_000)).toBe(new Date(0).toISOString());
  });

  it("keeps only filled detail pairs", () => {
    expect(detailPairs({ from: "none", to: "", reevaluated: 3 })).toEqual([
      ["from", "none"],
      ["reevaluated", "3"],
    ]);
  });
});
