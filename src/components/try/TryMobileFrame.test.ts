import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

/* إطار التجربة على الهاتف (٣٦٠): شريطٌ واحد، و«في الحقيقة» إفصاحٌ في لوحة العيّنة، وكلامٌ واضح. */
describe("trial frame on phones", () => {
  it("merges the role bar and stepper into the header bar below sm", () => {
    const h = read("components/try/TryHeader.tsx");
    expect(h).toContain("export function TryCompactBar");
    expect(h).toContain("data-trial-state");
    expect(h).toMatch(/className="hidden border-b border-bridge\/30 bg-background sm:block/);
    expect(h).toContain('"h-11 shrink-0 px-3 text-xs');
    expect(read("components/try/TryShell.tsx")).toContain("compact: <TryCompactBar");
  });

  it("marks the current step with aria-current=step in the compact rail", () => {
    const g = read("components/try/TryJourneyGuide.tsx");
    const at = g.indexOf("if (compact)");
    expect(at).toBeGreaterThan(0);
    expect(g.slice(at, at + 1500)).toContain('aria-current={current ? "step" : undefined}');
  });

  it("folds the live-platform note into the sample panel as a disclosure", () => {
    const r = read("components/try/TryRoleHeader.tsx");
    expect(r).toContain("data-try-sample-panel");
    expect(r).toMatch(/<details[\s\S]*<summary/);
    expect(r).toContain("{t.real} {real}");
    expect(r).toContain("min-h-11");
  });

  it("writes the sample notices in plain words with no DEMO code prefix", () => {
    for (const f of [
      "components/try/TryRoleHeader.tsx",
      "components/try/TryVerification.tsx",
      "components/try/story/TryStory.tsx",
    ])
      expect(read(f)).not.toContain("(DEMO-");
  });
});
