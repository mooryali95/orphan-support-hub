import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("home hero", () => {
  const home = read("src/routes/index.tsx");
  const preview = read("src/components/home/SampleJourneyPreview.tsx");

  it("states WAMY ownership once in the hero (one owner line, no owner plate)", () => {
    expect(home).not.toMatch(/OwnerPlate/);
    expect(home).not.toMatch(/ownerLockup/);
    expect((home.match(/brand\.ownerLine/g) ?? []).length).toBe(1);
  });

  it("the side card is a labelled sample from the demo module, never sealed", () => {
    expect(home).toMatch(/<SampleJourneyPreview/);
    expect(preview).toMatch(/from "@\/lib\/demo-network"/);
    expect(preview).toMatch(/data-sample-chip/);
    expect(preview).not.toMatch(/VerifiedSeal|KahataynMark|ownerLockup/);
  });

  it("keeps the hero tight so the stats band sits in the first view", () => {
    expect(home).not.toMatch(/pt-14 pb-12/);
    expect(home).not.toMatch(/mt-14 max-w-5xl md:mt-20/);
  });

  it("vision hero is about a fifth shorter", () => {
    const v = read("src/routes/vision.index.tsx");
    expect(v).not.toMatch(/py-20 text-center md:py-28/);
    expect(v).toMatch(/py-14 text-center md:py-20/);
  });
});
