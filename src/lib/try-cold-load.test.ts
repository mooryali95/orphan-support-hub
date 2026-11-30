import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// @ts-expect-error a plain .mjs script without types
import { tryRoutes } from "../../scripts/e2e-try-cold.mjs";

const routesDir = fileURLToPath(new URL("../routes", import.meta.url));
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("trial cold load check", () => {
  it("covers every role route the judges saw fail at 360", () => {
    const routes = tryRoutes(routesDir) as string[];
    for (const r of [
      "/try/country",
      "/try/office",
      "/try/supervisor",
      "/try/admin",
      "/try/support",
    ])
      expect(routes).toContain(r);
    expect(routes.some((r) => r.startsWith("/try/pay?child="))).toBe(true);
    // no parameter templates and no lazy file names leak in as paths
    expect(routes.filter((r) => /\$|lazy|_/.test(r.split("?")[0]!))).toEqual([]);
  });

  it("is listed in the trial manifest, so it leaves with the trial", () => {
    expect(src("../trial.manifest.json")).toContain("scripts/e2e-try-cold.mjs");
  });

  it("shows the verification panels only after mount, behind one stable fallback", () => {
    expect(src("components/try/TryVerification.tsx")).toMatch(
      /hydrated && demo \? <>\{children\}<\/> : <Busy \/>/,
    );
  });

  it("puts a way back first on /try/pay", () => {
    const pay = src("routes/try.pay.tsx");
    const back = pay.indexOf('data-testid="try-pay-back"');
    expect(back).toBeGreaterThan(0);
    expect(back).toBeLessThan(pay.indexOf("{c.title}", back));
  });
});
