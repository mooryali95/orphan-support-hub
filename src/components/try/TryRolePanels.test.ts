import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const ROLE_PAGES = [
  "routes/try.admin.lazy.tsx",
  "routes/try.country.lazy.tsx",
  "routes/try.supervisor.lazy.tsx",
];

describe("trial role panels", () => {
  it("each role page carries one sample notice, in its header", () => {
    for (const p of ROLE_PAGES) expect(src(p)).toMatch(/<TryRoleHeader[^>]*sample=\{t\.sample\}/);
    // the verification panels and settings no longer stack a second notice under the header
    expect(src("components/try/TryVerification.tsx")).not.toContain("TrySampleNotice");
    expect(src("components/try/TryAdminSettings.tsx")).not.toContain("TrySampleNotice");
    // the embedded overview leaves its banner to the page header
    expect(src("components/try/TryAdminHome.tsx")).toContain("noSampleBanner");
    expect(src("components/admin/overview/ManagementOverview.tsx")).toContain(
      "sample && !noSampleBanner",
    );
  });

  it("the merged notice is one sentence with the live-platform note folded away", () => {
    const h = src("components/try/TryRoleHeader.tsx");
    expect(h).toMatch(/<details[^>]*data-try-real/);
    expect(h).toContain("بياناتٌ نموذجية");
    expect(h).toContain("Sample data");
  });

  it("KPI rows carry one sample label and use red for overdue only", () => {
    const tiles = src("components/admin/today/TodayTiles.tsx");
    // tiles: neutral numbers, a red dot on overdue only, "Simulated" inside each tile in demo
    expect(tiles.match(/bg-destructive/g)).toHaveLength(1);
    expect(tiles).toMatch(/age: "overdue" \}\),\s*\/\/[^\n]*\n\s*tone: "bg-destructive"/);
    const strip = src("components/admin/today/CountryTodayStrip.tsx");
    // the country team's figures sit in the shared header, which adds "Simulated" to each itself
    expect(strip.match(/bg-destructive/g)).toHaveLength(1);
    expect(strip).toMatch(/label: t\.overdue,[\s\S]{0,160}dot: "bg-destructive"/);
    expect(src("components/try/TryRoleHeader.tsx")).toContain("sample: f.sample ?? t.sampleMark");
  });

  it("supervisor cards stack the visit button under the text below sm", () => {
    const s = src("routes/try.supervisor.lazy.tsx");
    expect(s).toContain('className="flex flex-col gap-3 sm:flex-row sm:items-center"');
    expect(s).toContain("min-h-11 w-full sm:w-auto sm:shrink-0");
  });
});
