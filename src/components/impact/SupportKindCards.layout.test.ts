import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// /try/impact at 360px in English scrolled sideways by 57px: the cards' grid had an
// auto column sized to the step chain's longest word («measurement»).
describe("support kind cards at phone width", () => {
  it("keeps the cards' column within its container", () => {
    const src = readFileSync("src/components/impact/SupportKindCards.tsx", "utf8");
    expect(src).toContain('className="grid grid-cols-[minmax(0,1fr)] gap-3"');
  });

  it("lets a long step label wrap inside its step", () => {
    const src = readFileSync("src/components/impact/SupportImpactParts.tsx", "utf8");
    expect(src).toMatch(/"mt-1\.5 block break-words px-1 text-center text-caption hyphens-auto"/);
  });
});
