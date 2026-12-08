import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { BRAND_CSS } from "@/config/brand-colors";
import { parseTheme, themeRootAttrs } from "@/lib/theme";

const ROOT = join(__dirname, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("theme follows the system when the visitor picked none", () => {
  it("parses no cookie as auto and keeps explicit choices", () => {
    expect(parseTheme(null)).toBe("auto");
    expect(parseTheme("a=1")).toBe("auto");
    expect(parseTheme("kh_theme=dark")).toBe("dark");
    expect(parseTheme("x=1; kh_theme=light")).toBe("light");
  });

  it("renders auto on <html> before first paint with both schemes", () => {
    expect(themeRootAttrs("auto")).toEqual({ className: "theme-auto", colorScheme: "light dark" });
    expect(themeRootAttrs("dark").className).toBe("dark");
    expect(themeRootAttrs("light").className).toBeUndefined();
    expect(read("src/routes/__root.tsx")).toMatch(/themeRootAttrs\(theme\)/);
  });

  it("ships dark tokens and the dark variant under prefers-color-scheme for auto", () => {
    expect(BRAND_CSS).toMatch(/@media \(prefers-color-scheme:dark\)\{:root\.theme-auto\{/);
    const css = read("src/styles.css");
    expect(css).toMatch(
      /@custom-variant dark \{[\s\S]*prefers-color-scheme: dark[\s\S]*\.theme-auto \*/,
    );
  });
});

describe("scroll reveal keeps text opaque", () => {
  it("animates transform only", () => {
    const motion = read("src/styles/motion.css");
    const keyframes = /@keyframes mo-reveal \{[\s\S]*?\n\}/.exec(motion)?.[0] ?? "";
    expect(keyframes).not.toMatch(/opacity/);
    const hidden = /\.mo-reveal\[data-inview="false"\] \{[^}]*\}/.exec(motion)?.[0] ?? "";
    expect(hidden).not.toMatch(/opacity/);
    const tryRise = /@keyframes try-rise \{[\s\S]*?\n\}/.exec(read("src/styles.css"))?.[0] ?? "";
    expect(tryRise).not.toMatch(/opacity/);
  });

  it("starts in view so first-viewport content never hides", () => {
    expect(read("src/lib/motion/use-in-view.ts")).toMatch(/useState\(true\)/);
  });
});

describe("site shell on phones", () => {
  it("pads the page by the tab bar height and safe area", () => {
    const css = read("src/styles.css");
    expect(css).toMatch(
      /padding-bottom: calc\(var\(--tabbar-h\) \+ env\(safe-area-inset-bottom, 0px\)\)/,
    );
    expect(css).toMatch(/scroll-padding-bottom: calc\(var\(--tabbar-h/);
    expect(read("src/components/mobile/MobileTabBar.tsx")).toMatch(/keepFocusedFieldAboveTabBar/);
  });

  it("shows the owner line, not the plate, in the small lockup below sm", () => {
    const lockup = read("src/components/brand/OwnerLockup.tsx");
    expect(lockup).toMatch(
      /sm && \(?\s*<OwnerLine\s+compact[^>]*className=(?:"sm:hidden"|\{cn\(\s*"sm:hidden")/,
    );
    expect(lockup).toMatch(
      /variant="header"\s+className=\{cn\("shrink-0", sm && "max-sm:hidden"\)\}/,
    );
  });

  it("hides the menu below sm where the tab bar carries navigation", () => {
    const header = read("src/components/SiteHeader.tsx");
    expect(header).toMatch(/const tabBar = showsTabBar\(pathname\)/);
    expect(header.match(/tabBar && "max-sm:hidden"/g)?.length).toBe(2);
    expect(read("src/components/SiteFooter.tsx")).toMatch(/data-phone-prefs/);
  });
});
