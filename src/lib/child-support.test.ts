import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { GIVING_TRACKS } from "@/config/giving-tracks";
import { CHILD_TRACKS, childSupportView } from "@/lib/child-support";

const at = (p: string) => new URL(`../${p}`, import.meta.url);
const src = (p: string) => readFileSync(at(p), "utf8");
// the trial child page is removed at launch (trial.manifest.json); the real page stays checked
const trialPage = existsSync(at("routes/try.$childId.tsx"));

// Regression: on a named child's page, switching from monthly support to qualification
// opened the support map (real: `/support` dropped the child in a trial session; trial: the
// track links went to `/try/support`). The child must stay the subject on every track.
describe("support decision for a named child", () => {
  it("covers every giving track and keeps the child as the subject", () => {
    expect([...CHILD_TRACKS].sort()).toEqual([...GIVING_TRACKS].sort());
    for (const track of CHILD_TRACKS) {
      const view = childSupportView(track);
      expect(view.subject).toBe("child");
      expect(view.track).toBe(track);
      expect(view.panel).toBe(track === "monthly" ? "sponsor" : "pledge");
    }
  });

  it("real and trial child pages share one track switch, with no jump to the map", () => {
    const real = src("routes/orphans.$orphanId.tsx");
    const pages = [real];
    if (trialPage) {
      const trial = src("routes/try.$childId.tsx");
      expect(trial).not.toContain('to="/try/support"');
      expect(trial).toContain("forChild={data.id}");
      pages.push(trial);
    }
    for (const page of pages) {
      expect(page).toContain("<ChildTrackTabs");
      expect(page).not.toMatch(/role="tablist"/);
    }
  });

  it("the support page never swaps a named child for the trial map", () => {
    expect(src("routes/support.tsx")).toMatch(/!demo \|\| !DemoSupportMap \|\| orphan\)/);
  });
});
