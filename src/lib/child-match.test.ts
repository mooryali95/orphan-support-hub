import { describe, expect, it } from "vitest";

import type { OrphanCardRow } from "@/integrations/supabase/types.extra";
import {
  ageBandOf,
  answersOf,
  findMatch,
  matchAttempts,
  matchStep,
  parseMatchSearch,
  type MatchFilters,
  type MatchSource,
} from "@/lib/child-match";

const row = (id: string): OrphanCardRow => ({
  id,
  code: id,
  display_name: id,
  gender: null,
  country: "AL",
  region: null,
  education_stage: null,
  age_band: "age_6_11",
  monthly_need: 100,
  funded_monthly: 0,
  currency: "EUR",
  status: "approved",
  org_id: null,
  created_at: "2026-01-01",
  gap: 100,
  building: false,
  waiting_days: 10,
});

function source(answer: (f: MatchFilters) => string[] | "error"): MatchSource & {
  asked: MatchFilters[];
} {
  const asked: MatchFilters[] = [];
  return {
    asked,
    sample: false,
    countries: async () => [],
    find: async (f) => {
      asked.push(f);
      const a = answer(f);
      return a === "error"
        ? { rows: [], total: 0, error: "down" }
        : { rows: a.map(row), total: a.length, error: null };
    },
  };
}

describe("child match: the link is the only state", () => {
  it("reads only known values and drops the rest", () => {
    expect(parseMatchSearch({ c: "AL", a: "age_6_11", k: "monthly", n: "2" })).toEqual({
      c: "AL",
      a: "age_6_11",
      k: "monthly",
      n: 2,
    });
    expect(parseMatchSearch({ c: "", a: "age_18_plus", k: "gift", n: -1 })).toEqual({});
    expect(parseMatchSearch({ c: "x".repeat(81) })).toEqual({});
  });

  it("asks the first unanswered question, in order", () => {
    expect(matchStep({})).toBe(1);
    expect(matchStep({ c: "any" })).toBe(2);
    expect(matchStep({ c: "any", a: "any" })).toBe(3);
    expect(matchStep({ c: "any", a: "any", k: "monthly" })).toBe("result");
    // an age without a country still starts from the country
    expect(matchStep({ a: "any", k: "monthly" })).toBe(1);
  });

  it("turns «any» into no filter", () => {
    expect(answersOf({ c: "any", a: "any", k: "in_kind" })).toEqual({ kind: "in_kind" });
    expect(answersOf({ c: "AL", a: "age_12_14", k: "monthly" })).toEqual({
      country: "AL",
      ageBand: "age_12_14",
      kind: "monthly",
    });
    expect(answersOf({ c: "AL" })).toBeNull();
  });
});

describe("child match: widening", () => {
  it("keeps the country longer than the age", () => {
    expect(matchAttempts({ country: "AL", ageBand: "age_6_11", kind: "monthly" })).toEqual([
      { filters: { country: "AL", ageBand: "age_6_11" }, widened: "none" },
      { filters: { country: "AL" }, widened: "age" },
      { filters: { ageBand: "age_6_11" }, widened: "country" },
      { filters: {}, widened: "both" },
    ]);
  });

  it("asks once when nothing can be widened", () => {
    expect(matchAttempts({ kind: "monthly" })).toEqual([{ filters: {}, widened: "none" }]);
  });

  it("prefers a running programme for qualification, then any child", () => {
    const a = matchAttempts({ country: "AL", kind: "qualification" });
    expect(a[0]).toEqual({ filters: { country: "AL", building: true }, widened: "none" });
    expect(a[1]).toEqual({ filters: { country: "AL" }, widened: "none" });
  });

  it("never filters by gender or by the size of the gap", () => {
    for (const kind of ["monthly", "qualification", "in_kind"] as const) {
      for (const at of matchAttempts({ country: "AL", ageBand: "under_6", kind })) {
        expect(
          Object.keys(at.filters).every((k) => ["country", "ageBand", "building"].includes(k)),
        ).toBe(true);
      }
    }
  });
});

describe("child match: the suggestion", () => {
  const answers = { country: "AL", ageBand: "age_6_11", kind: "monthly" } as const;

  it("gives the first card of the first attempt that has one", async () => {
    const s = source((f) => (f.ageBand ? [] : ["a", "b"]));
    const r = await findMatch(s, answers);
    expect(r).toMatchObject({ state: "found", widened: "age", total: 2, index: 0 });
    expect(r.state === "found" && r.child.id).toBe("a");
    expect(s.asked).toHaveLength(2);
  });

  it("«another» moves inside the same attempt and wraps", async () => {
    const s = source(() => ["a", "b", "c"]);
    const second = await findMatch(s, answers, 1);
    const wrapped = await findMatch(s, answers, 3);
    expect(second.state === "found" && second.child.id).toBe("b");
    expect(wrapped.state === "found" && wrapped.child.id).toBe("a");
  });

  it("says «none» only when every attempt answered empty", async () => {
    expect(
      await findMatch(
        source(() => []),
        answers,
      ),
    ).toEqual({ state: "none" });
  });

  it("an error is not «no children»", async () => {
    expect(
      await findMatch(
        source(() => "error"),
        answers,
      ),
    ).toEqual({ state: "failed" });
  });

  it("maps an age in years to the directory's bands", () => {
    expect([5, 6, 11, 12, 14, 15, 17, 18].map(ageBandOf)).toEqual([
      "under_6",
      "age_6_11",
      "age_6_11",
      "age_12_14",
      "age_12_14",
      "age_15_17",
      "age_15_17",
      "age_18_plus",
    ]);
  });
});
