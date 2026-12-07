import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("trial header on phones (360/390)", () => {
  it("the subrow keeps the CTA in its own column with an 8px gap, so the rail shrinks first", () => {
    const s = read("src/components/try/TryHeader.tsx");
    expect(s).toMatch(/grid-cols-\[minmax\(0,1fr\)_auto\][^"]*gap-2/);
  });

  it("the demo chip shrinks and truncates below sm instead of crowding its neighbours", () => {
    const s = read("src/components/try/TryHeader.tsx");
    expect(s).toMatch(/data-trial-pill[\s\S]*?min-w-0 shrink[\s\S]*?truncate/);
  });

  it("the phone rail shows the step count n/3 inside one chip, never a long cut label", () => {
    const s = read("src/components/try/TryJourneyGuide.tsx");
    const compact = s.slice(s.indexOf("data-rail-compact"), s.indexOf("<ol aria-label"));
    expect(compact).toMatch(/data-rail-count/);
    expect(compact).toContain("`${step}/${stages.length}`");
    expect(compact).toMatch(/sr-only">\{c\.stepOf/);
    // no progress bar competing for width on phones
    expect(compact).not.toMatch(/w-16/);
  });

  it("the hero note under the buttons is short, with a 44px link to detail", () => {
    const s = read("src/routes/try.index.tsx");
    expect(s).not.toMatch(/<TrustLine/);
    expect(s).toMatch(
      /data-try-hero-note[\s\S]*?to="\/legal\/terms"\s+className="inline-flex min-h-11/,
    );
  });
});
