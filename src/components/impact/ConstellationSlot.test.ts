import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ConstellationSlot } from "./ConstellationSlot";

describe("ConstellationSlot", () => {
  it("renders nothing with no support to draw", () => {
    expect(ConstellationSlot({ ledgers: [] })).toBeNull();
  });

  it("sits between the kind cards and «سجلّ الأثر» and loads the sky lazily", () => {
    const page = readFileSync("src/components/impact/MyChildrenNow.tsx", "utf8");
    const cards = page.indexOf("{kindCards && <div");
    const slot = page.indexOf("<ConstellationSlot");
    const record = page.indexOf('aria-labelledby="impact-record"');
    expect(cards).toBeGreaterThan(-1);
    expect(slot).toBeGreaterThan(cards);
    expect(record).toBeGreaterThan(slot);
    expect(page).not.toMatch(/from "@\/components\/impact\/constellation/);
    const own = readFileSync("src/components/impact/ConstellationSlot.tsx", "utf8");
    expect(own).toMatch(
      /lazy\(\(\) =>\s*import\("@\/components\/impact\/constellation\/ImpactConstellation"\)/,
    );
  });
});
