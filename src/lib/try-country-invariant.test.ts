import { describe, expect, it } from "vitest";

import { countryName } from "./countries";
import { buildConstellation } from "./impact-constellation";
import { addGift, TRY_CHILDREN } from "./try-demo";
import { tryPlace } from "./try-places";
import { sampleReportMonths } from "./try-report-months";
import { loadPledges, seedSamplePledges, tryInKind, tryMyPledges } from "./try-support";

/*
 * «مريم في مصر لا تُسلَّم في تيرانا»: لكلّ طفلٍ في التجربة، ما يُبذَر من تعهّداتٍ عيّنة وتسليماتها
 * ونجومها في دولة الطفل المكفول نفسها، لا في أوّل دولةٍ في القائمة.
 */
const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
const now = new Date("2026-11-18T00:00:00Z");
const MONTH = 30.44 * 86_400_000;

describe("trial country invariant", () => {
  const placed = TRY_CHILDREN.filter((k) => tryPlace(k.co));

  it("covers every trial child that stands in a trial place", () => {
    expect(placed.length).toBeGreaterThan(1);
    expect(new Set(placed.map((k) => k.co)).size).toBeGreaterThan(1);
  });

  for (const child of placed) {
    it(`seeds sample pledges, deliveries and stars in ${child.co} for ${child.id}`, () => {
      const store = mem();
      addGift({ childId: child.id, amount: 20, cadence: "monthly" }, store, now);
      expect(seedSamplePledges(store, now)).toBe(true);
      const pledges = loadPledges(store);
      expect(pledges.length).toBe(2);
      for (const p of pledges) expect(p.co).toBe(child.co);

      const later = new Date(now.getTime() + 4 * MONTH);
      for (const locale of ["ar", "en"] as const) {
        const rows = tryMyPledges(pledges, later, locale);
        for (const r of rows) {
          expect(r.country_code).toBe(child.co);
          for (const d of r.deliveries ?? []) {
            if (d.stage === "delivered") expect(d.place).toBe(countryName(child.co, locale));
          }
        }
        const inKind = tryInKind(pledges, later, locale);
        for (const k of inKind) {
          expect(k.countryCode).toBe(child.co);
          for (const d of k.deliveries) {
            if (d.stage === "delivered") expect(d.place).toBe(countryName(child.co, locale));
          }
        }
        const stars = buildConstellation({
          ledgers: [],
          qualification: [],
          inKind,
          reports: sampleReportMonths(
            inKind.map((k) => k.countryCode ?? ""),
            later,
          ),
        });
        for (const s of stars) expect(s.countryCode).toBe(child.co);
      }
    });
  }

  it("an Egyptian child's sample never mentions Albania", () => {
    const egypt = placed.find((k) => k.co === "EG");
    if (!egypt) return;
    const store = mem();
    addGift({ childId: egypt.id, amount: 20, cadence: "monthly" }, store, now);
    seedSamplePledges(store, now);
    const text = JSON.stringify(
      tryMyPledges(loadPledges(store), new Date(now.getTime() + 3 * MONTH), "ar"),
    );
    expect(text).not.toContain(countryName("AL", "ar"));
  });
});

describe("trial board country invariant", () => {
  it("puts every sample group and need in its own country's places", async () => {
    const { TRY_PLACES } = await import("./try-places");
    const { boardGroups } = await import("./try-board-groups");
    const { boardNeeds } = await import("./try-board-needs");
    const regionsOf = new Map(TRY_PLACES.map((p) => [p.co, new Set(p.regions.map((r) => r.id))]));
    const groups = boardGroups(TRY_PLACES);
    const needs = boardNeeds(TRY_PLACES);
    expect(groups.length).toBeGreaterThan(0);
    expect(needs.length).toBeGreaterThan(0);
    for (const g of groups) {
      expect(g.id).toBe(`DEMO-GRP-${g.co}`);
      expect(regionsOf.get(g.co)?.has(g.region)).toBe(true);
    }
    for (const n of needs) expect(regionsOf.get(n.co)?.has(n.region)).toBe(true);
  });
});
