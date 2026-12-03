import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("home, tab bar and safeguarding copy (round 4)", () => {
  it("tab bar labels are at least 13px and the bar is separated", () => {
    const src = read("src/components/mobile/MobileTabBar.tsx");
    expect(src).toContain("text-caption");
    expect(src).not.toMatch(/py-2 text-xs/);
    expect(src).toMatch(/border-t border-border[^"]*shadow-/);
    const css = read("src/styles.css");
    expect(css).toContain(
      "padding-bottom: calc(var(--tabbar-h) + env(safe-area-inset-bottom, 0px))",
    );
  });

  it("the trust line is 13px muted, not 12px", () => {
    const src = read("src/components/brand/TrustLine.tsx");
    expect(src).toContain("text-caption");
    expect(src).toContain("text-muted-foreground");
    expect(src).not.toMatch(/text-xs/);
  });

  it("the proof band spans the hero container and its notes are high contrast", () => {
    const src = read("src/routes/index.tsx");
    expect(src).toMatch(/className="mt-14 w-full md:mt-20"\s*data-proof-band/);
    expect(src).not.toContain("mx-auto grid max-w-3xl grid-cols-2");
    expect(src).toMatch(/text-foreground\/80"\s*data-home-launching/);
    expect(src).toMatch(/text-foreground\/80"\s*data-home-proof-source/);
  });

  it("safeguarding response times are pending WAMY, never invented", () => {
    const src = read("src/routes/safeguarding.tsx");
    expect(src).toContain("بانتظار اعتماد الندوة");
    expect(src).toContain("pending WAMY confirmation");
    expect(src).not.toMatch(/\d+\s*(hours?|days?|ساعة|ساعات|يوم|أيام)/);
    expect(src).not.toMatch(/[٠-٩]+\s*(ساعة|ساعات|يوم|أيام)/);
  });
});
