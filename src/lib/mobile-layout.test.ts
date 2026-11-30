import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/*
 * تخطيط الهاتف المشترك: حشوةٌ سفلية واحدة بقدر الشريط السفلي ومنطقة الأمان لكلّ صفحة، وأهداف
 * نقرٍ لا تقلّ عن ٢٤ بكسل (٤٤ للأفعال الأساسية)، ورأسٌ يقبل شريط التجربة المدمج دون أن يستورده.
 */
describe("shared mobile layout", () => {
  it("pads every page by the tab bar height plus the safe area, once", () => {
    const css = read("styles.css");
    expect(css).toContain("--tabbar-h: 4rem");
    expect(css).toMatch(
      /body:has\(\[data-testid="mobile-tab-bar"\]\)\s*\{\s*padding-bottom:\s*calc\(var\(--tabbar-h\) \+ env\(safe-area-inset-bottom, 0px\)\)/,
    );
    const bar = read("components/mobile/MobileTabBar.tsx");
    expect(bar).toContain("h-[var(--tabbar-h)]");
    // no per-page spacer: the padding lives in the shared stylesheet only
    expect(bar).not.toMatch(/h-\[calc\(4rem/);
  });

  it("keeps the skip link, office filters, source links and map dots at least 24px", () => {
    // the header's skip link is the shared SkipLink (also on /auth)
    expect(read("components/SiteHeader.tsx")).toContain("<SkipLink />");
    expect(read("components/kit/SkipLink.tsx")).toMatch(/href="#main"\s+className="[^"]*min-h-11/);
    const offices = read("components/offices/OfficesMap.tsx");
    expect(offices).not.toContain("min-h-9");
    expect(offices.match(/min-h-6|min-h-11/g)?.length).toBeGreaterThanOrEqual(3);
    expect(read("components/map/NetworkLayer.tsx")).toMatch(/SourceLink[\s\S]*min-h-6/);
    // the pulsing ring shrinks to 0.6; a still r=14 (28px on screen) circle keeps the target
    expect(read("components/map/WorldMap.tsx")).toMatch(
      /<circle r=\{14\} data-hit className="fill-transparent" \/>\s*<circle r=\{14\} className="map-pulse pointer-events-none/,
    );
    const links =
      read("components/SiteFooter.tsx").match(/<Link[\s\S]*?className="([^"]*)"/g) ?? [];
    expect(links.length).toBeGreaterThan(0);
    for (const l of links) expect(l).toMatch(/min-h-11/);
  });

  it("gives the trial a 44px phone bar through a slot, never an import", () => {
    const header = read("components/SiteHeader.tsx");
    expect(header).toContain("trial?.compact");
    expect(header).toContain('trial?.compact ? "h-11" : "h-16"');
    expect(header).not.toMatch(/from "@\/components\/try\//);
    expect(read("lib/trial-slots.ts")).toContain("compact?: ReactNode");
  });
});
