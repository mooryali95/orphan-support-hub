import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// @ts-expect-error سكربت .mjs بلا أنواع
import * as out from "../../scripts/build-output.mjs";

const {
  COMPLETE_MARK,
  URL_FILE,
  baseUrl,
  outputStamp,
  outputState,
  requestedPort,
  swapOutput,
  tempOutput,
} = out;
// @ts-expect-error سكربت .mjs بلا أنواع
import { PINNED } from "../../scripts/e2e-deps.mjs";
// @ts-expect-error سكربت .mjs بلا أنواع
import { installArgs, mismatched } from "../../scripts/e2e-install.mjs";
// @ts-expect-error سكربت .mjs بلا أنواع
import { baselineAction, mayWriteBaselines } from "../../scripts/visual-policy.mjs";

const root = () => mkdtempSync(join(tmpdir(), "kh-out-"));
function fakeBuild(dir: string, body: string) {
  mkdirSync(join(dir, "server"), { recursive: true });
  writeFileSync(join(dir, "server", "index.mjs"), body);
}

describe("atomic build swap", () => {
  it("replaces .output in one rename and marks it complete", () => {
    const r = root();
    fakeBuild(join(r, ".output"), "old");
    const tmp = tempOutput(r, 1);
    fakeBuild(tmp, "new");
    swapOutput(r, tmp, 1);
    expect(readFileSync(join(r, ".output/server/index.mjs"), "utf8")).toBe("new");
    expect(existsSync(join(r, ".output", COMPLETE_MARK))).toBe(true);
    expect(existsSync(tmp)).toBe(false);
    expect(existsSync(join(r, ".output.old-1"))).toBe(false);
    expect(outputState(r)).toBe("ok");
  });

  it("refuses a half-written build and keeps the old one", () => {
    const r = root();
    fakeBuild(join(r, ".output"), "old");
    const tmp = tempOutput(r, 2);
    mkdirSync(tmp);
    expect(() => swapOutput(r, tmp, 2)).toThrow();
    expect(readFileSync(join(r, ".output/server/index.mjs"), "utf8")).toBe("old");
  });

  it("reports missing and partial builds and changes stamp on swap", () => {
    const r = root();
    expect(outputState(r)).toBe("missing");
    expect(outputStamp(r)).toBeNull();
    fakeBuild(join(r, ".output"), "plain vite build");
    expect(outputState(r)).toBe("partial");
    const before = outputStamp(r);
    const tmp = tempOutput(r, 3);
    fakeBuild(tmp, "next");
    swapOutput(r, tmp, 3);
    expect(outputStamp(r)).not.toBe(before);
  });

  it("vite.config routes the build to KH_BUILD_OUT and package build uses it", () => {
    expect(readFileSync("vite.config.ts", "utf8")).toMatch(/KH_BUILD_OUT/);
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.scripts.build).toBe("node scripts/build-atomic.mjs");
  });
});

describe("serve port and e2e base url", () => {
  it("honours PORT and defaults to 4173", () => {
    expect(requestedPort({ PORT: "4310" })).toEqual({ port: 4310, explicit: true });
    expect(requestedPort({})).toEqual({ port: 4173, explicit: false });
    expect(requestedPort({ PORT: "nope" }).explicit).toBe(false);
  });

  it("e2e scripts follow BASE_URL, PORT, then the server's chosen url", () => {
    const r = root();
    expect(baseUrl({}, r)).toBe("http://127.0.0.1:4173");
    writeFileSync(join(r, URL_FILE), "http://127.0.0.1:41999\n");
    expect(baseUrl({}, r)).toBe("http://127.0.0.1:41999");
    expect(baseUrl({ PORT: "4310" }, r)).toBe("http://127.0.0.1:4310");
    expect(baseUrl({ BASE_URL: "https://x.test" }, r)).toBe("https://x.test");
  });

  it("every e2e script reads the shared base url", () => {
    // try-cold is a trial file, gone after `trial:remove`
    for (const f of ["a11y", "smoke", "vision", "try-cold"].filter((f) =>
      existsSync(`scripts/e2e-${f}.mjs`),
    ))
      expect(readFileSync(`scripts/e2e-${f}.mjs`, "utf8")).toMatch(/baseUrl\(\)/);
    // visual starts its own server through ensureServer, which falls back to baseUrl
    expect(readFileSync("scripts/e2e-visual.mjs", "utf8")).toContain("ensureServer()");
    expect(readFileSync("scripts/e2e-server.mjs", "utf8")).toMatch(/BASE_URL \?\? baseUrl\(env\)/);
  });
});

describe("e2e deps", () => {
  it("pins the versions the scripts check", () => {
    expect(PINNED).toEqual({
      playwright: "1.63.0",
      "axe-core": "4.10.2",
      pngjs: "7.0.0",
      pixelmatch: "5.3.0",
    });
    expect(installArgs("/p")).toEqual(
      expect.arrayContaining([
        "playwright@1.63.0",
        "axe-core@4.10.2",
        "pngjs@7.0.0",
        "pixelmatch@5.3.0",
      ]),
    );
  });

  it("flags a mismatched install", () => {
    const r = root();
    mkdirSync(join(r, "node_modules/playwright"), { recursive: true });
    writeFileSync(join(r, "node_modules/playwright/package.json"), '{"version":"1.99.0"}');
    expect(mismatched(r).map(([n]: [string, string]) => n)).toContain("playwright");
  });

  it("a11y waits for fonts and a frame before axe", () => {
    const s = readFileSync("scripts/e2e-a11y.mjs", "utf8");
    expect(s).toMatch(/document\.fonts\?\.ready/);
    expect(s).toMatch(/requestAnimationFrame/);
    expect(s.indexOf("await settle(page)")).toBeLessThan(s.indexOf("addScriptTag"));
  });
});

describe("visual baselines come from CI", () => {
  it("never writes baselines locally", () => {
    expect(mayWriteBaselines({})).toBe(false);
    expect(baselineAction({ update: true, exists: true }, {})).toBe("missing");
    expect(baselineAction({ update: false, exists: false }, {})).toBe("missing");
    expect(baselineAction({ update: false, exists: true }, {})).toBe("compare");
    expect(baselineAction({ update: false, exists: false }, { CI: "true" })).toBe("write");
  });

  it("CI uploads the runner's shots as baselines", () => {
    const ci = readFileSync(".github/workflows/ci.yml", "utf8");
    expect(ci).toMatch(/VISUAL_SAVE_ALL: "1"/);
    expect(ci).toMatch(/name: visual-baselines/);
    expect(ci).toMatch(/trial-removal:/);
  });
});

describe("theme transitions wait for hydration", () => {
  it("styles.css disables transitions until data-hydrated", () => {
    expect(readFileSync("src/styles.css", "utf8")).toMatch(/html:not\(\[data-hydrated\]\) \*/);
    expect(readFileSync("src/routes/__root.tsx", "utf8")).toMatch(/markHydrated\(\)/);
  });
});
