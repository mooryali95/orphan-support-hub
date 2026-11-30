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
    expect(src("routes/try.admin.lazy.tsx")).toContain("noSampleBanner");
    expect(src("components/admin/overview/ManagementOverview.tsx")).toContain(
      "sample && !noSampleBanner",
    );
  });

  it("the merged notice collapses on phones and keeps the hall sample wording", () => {
    const h = src("components/try/TryRoleHeader.tsx");
    expect(h).toMatch(/<details className=\{`group sm:hidden/);
    expect(h).toContain('sample: "بيانات نموذجية"');
    expect(h).toContain('sample: "Sample data"');
    const live = src("lib/hall/live.ts");
    expect(live).toContain('sample: "بيانات نموذجية"');
  });

  it("KPI rows carry one sample label and use red for overdue only", () => {
    const tiles = src("components/admin/today/TodayTiles.tsx");
    expect(tiles.match(/<SampleTag>/g)).toHaveLength(1);
    expect(tiles.match(/text-destructive/g)).toHaveLength(1);
    expect(tiles).toMatch(/age: "overdue" \}\),\s*\/\/[^\n]*\n\s*tone: "text-destructive"/);
    const strip = src("components/admin/today/CountryTodayStrip.tsx");
    expect(strip.match(/<SampleTag>/g)).toHaveLength(1);
    expect(strip.match(/text-destructive/g)).toHaveLength(1);
    expect(strip).toMatch(/label: t\.overdue,[\s\S]{0,80}tone: "text-destructive"/);
  });

  it("supervisor cards stack the visit button under the text below sm", () => {
    const s = src("routes/try.supervisor.lazy.tsx");
    expect(s).toContain('className="flex flex-col gap-3 sm:flex-row sm:items-center"');
    expect(s).toContain("min-h-11 w-full sm:w-auto sm:shrink-0");
  });
});
