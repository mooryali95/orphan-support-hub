import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

/* إطار التجربة على الهاتف (٣٦٠): شريطٌ واحد، و«في الحقيقة» إفصاحٌ في لوحة العيّنة، وكلامٌ واضح. */
describe("trial frame on phones", () => {
  it("keeps a single header row below sm and moves role and step under it", () => {
    const h = read("components/try/TryHeader.tsx");
    expect(h).toContain("export function TryCompactBar");
    expect(h).toContain("data-trial-state");
    const bar = h.slice(h.indexOf("export function TryCompactBar"));
    expect(bar).not.toContain("TryRoleChip");
    expect(bar).not.toContain("TryJourneyRail");
    // the subrow shows on phones too, carrying the role or the step counter
    expect(h).toContain('className="border-b border-bridge/30 bg-background print:hidden"');
    expect(h).toContain('"h-11 shrink-0 px-3 text-xs');
    expect(read("components/try/TryShell.tsx")).toContain("compact: <TryCompactBar");
  });

  it("gives the phone CTA a visible word, an accessible name and a tooltip", () => {
    const h = read("components/try/TryHeader.tsx");
    // not «ابدأ»: it read like «ابدأ الكفالة» while it leaves the demo
    expect(h).toContain('startShort: "الحقيقية"');
    expect(h).not.toContain("max-[419px]:sr-only");
    expect(h).toContain("aria-label={inRow ? text : undefined}");
    expect(h).toContain("title={inRow ? text : undefined}");
  });

  it("never opens the real sign in straight from the demo bar", () => {
    const h = read("components/try/TryHeader.tsx");
    expect(h).toContain("data-try-real-confirm");
    expect(h).not.toMatch(/data-try-real="register"[\s\S]{0,200}onClick=\{register\}/);
  });

  it("gives trial chips and step links a 44px tap area", () => {
    expect(read("components/try/TryHeader.tsx")).toMatch(/data-trial-pill[\s\S]*min-h-11/);
    expect(read("components/try/TryJourneyGuide.tsx")).not.toContain("min-h-10");
    expect(read("components/try/TryRoleChip.tsx")).not.toContain("min-h-10");
    expect(read("components/try/TryRoleHeader.tsx")).not.toContain("sm:min-h-8");
  });

  it("writes the sample banner in one sentence and one weight", () => {
    const r = read("components/try/TryRoleHeader.tsx");
    expect(r).not.toContain("<strong>");
    expect(r).toContain('sampleLead: "بياناتٌ نموذجية بأسماءٍ مستعارة، ولا يُخصم شيء."');
  });

  it("keeps the owner line on one line at 360", () => {
    const o = read("components/brand/OwnerLockup.tsx");
    const line = o.slice(
      o.indexOf("export function OwnerLine"),
      o.indexOf("export function WamyLogo"),
    );
    expect(line).not.toContain("text-balance");
    expect(line.match(/whitespace-nowrap/g)?.length).toBe(2);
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
