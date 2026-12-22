import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

import { isTrialPath, TRIAL_ENABLED } from "@/lib/trial-gate";

/**
 * الرأس الموحّد (docs/audit/header-and-platform-review.ar.md، القسم ٣): صفٌّ ملتصقٌ واحد هو
 * `SiteHeader`. في التجربة حبّةٌ واحدة وزرٌّ واحد وصفٌّ ثانٍ غير ملتصق، تُحقن كلّها عبر
 * `src/lib/trial-slots.ts`، وحالة التجربة من المسار وحده.
 */
const ROOT = join(__dirname, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const header = read("src/components/SiteHeader.tsx");

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

describe("unified header", () => {
  it("has no DemoModeBar and no stacked trial bars", () => {
    expect(existsSync(join(ROOT, "src/components/DemoModeBar.tsx"))).toBe(false);
    const offenders = walk(join(ROOT, "src"))
      .filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith("unified-header.test.ts"))
      .filter((f) =>
        /DemoModeBar|data-demo-bar|data-try-bar|--demo-bar-h|--try-bar-h|--site-header-h/.test(
          readFileSync(f, "utf8"),
        ),
      )
      .map((f) => relative(ROOT, f).split(sep).join("/"));
    expect(offenders).toEqual([]);
  });

  it("derives trial state from the route only", () => {
    expect(isTrialPath("/try")).toBe(TRIAL_ENABLED);
    expect(isTrialPath("/try/admin")).toBe(TRIAL_ENABLED);
    for (const real of ["/", "/vision", "/vision/me", "/auth", "/dashboard", "/trying", "/hall"])
      expect(isTrialPath(real)).toBe(false);
    // the header reads the route, never the session flag
    expect(header).toMatch(/isTrialPath\(pathname\)/);
    expect(header).not.toMatch(/sessionStorage|useDemo|isDemoSession|demo-mode/);
    expect(read("src/routes/__root.tsx")).not.toMatch(/platform-demo-mode|sessionStorage/);
  });

  it("shows no real CTA inside /try: one trial button replaces them", () => {
    // the sponsor and sign-in buttons sit in the non-trial branch only
    const cta = header.indexOf("trial.cta");
    expect(cta).toBeGreaterThan(-1);
    expect(header.slice(header.indexOf("{trial ? ("), cta)).not.toMatch(/c\.(sponsor|signIn)/);
    expect(header).toMatch(/!user && !trial && \(/);
    // the trial shell fills the slots, including the single real-journey button (gone with the trial)
    if (!TRIAL_ENABLED) return;
    const shell = read("src/components/try/TryShell.tsx");
    expect(shell).toMatch(/TrialHeaderContext\.Provider/);
    expect(shell).toMatch(/cta: <TryHeaderCta \/>/);
    expect(read("src/components/try/TryHeader.tsx")).not.toMatch(/اكفل يتيمًا|تسجيل الدخول/);
  });

  it("keeps in the menu what the bar has no room for, and the bell on the real side alone", () => {
    // the widths themselves are measured in scripts/e2e-real-pages.mjs (header), which outlives the
    // trial, and the trial's own bar in scripts/e2e-support-sheet.mjs
    expect(header).toMatch(/const crowded = Boolean\(user && !trial\)/);
    expect(header).toMatch(/\{crowded && <NotificationBell \/>\}/);
    const menu = header.slice(header.indexOf('id="site-mobile-nav"'));
    expect(menu).toMatch(/\{crowded && \(\s*<Link\s+to="\/workspaces"[\s\S]*?md:hidden/);
    // each control leaves the menu exactly where the bar takes it up
    expect(header).toContain('<ThemeSwitch className="hidden xl:inline-grid" />');
    expect(header).toContain('<LanguageSwitch compact className="hidden md:inline-flex" />');
    expect(menu).toMatch(/xl:hidden">\s*<LanguageSwitch className="justify-start md:hidden" \/>/);
    // from lg to xl the real header has no menu, and the account pages have no footer to hold the
    // appearance: their own row carries it at exactly those widths
    const shell = read("src/components/DashboardShell.tsx");
    expect(shell).not.toContain("SiteFooter");
    expect(shell).toContain('<ThemeSwitch className="hidden lg:max-xl:inline-grid" />');
  });

  it("SiteHeader imports no trial file", () => {
    const specs = [...header.matchAll(/from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']/g)].map(
      (m) => m[1] ?? m[2],
    );
    expect(specs.length).toBeGreaterThan(0);
    for (const s of specs) expect(s).not.toMatch(/(^|\/)try[-/]|components\/try|hall\/trial/);
    expect(specs).toContain("@/lib/trial-slots");
  });
});
