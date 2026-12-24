import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cachedPublic, clearPublicCache } from "./public-cache";

describe("cachedPublic", () => {
  beforeEach(() => clearPublicCache());

  it("serves a fresh hit without calling the loader again", async () => {
    const load = vi.fn(async () => 1);
    let t = 0;
    expect(await cachedPublic("k", 1000, load, undefined, () => t)).toBe(1);
    t = 999;
    expect(await cachedPublic("k", 1000, load, undefined, () => t)).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
    t = 1000;
    await cachedPublic("k", 1000, load, undefined, () => t);
    expect(load).toHaveBeenCalledTimes(2);
  });

  // Workers: وعدٌ لا يكتمل إلا في الطلب الذي بدأه. كان من ينتظره بعده يسقط حتى يموت العامل.
  it("never makes a caller wait for a load another request started", async () => {
    void cachedPublic("k", 1000, () => new Promise<string>(() => {}));
    expect(await cachedPublic("k", 1000, async () => "x")).toBe("x");
    // وما نجح يُشارَك قيمةً
    expect(await cachedPublic("k", 1000, async () => "y")).toBe("x");
  });

  it("does not keep results the caller rejects (errors)", async () => {
    const load = vi.fn(async () => ({ error: "down" }));
    const keep = (v: { error: string | null }) => !v.error;
    await cachedPublic("k", 1000, load, keep);
    await cachedPublic("k", 1000, load, keep);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not keep a rejected load", async () => {
    await expect(
      cachedPublic("k", 1000, async () => {
        throw new Error("x");
      }),
    ).rejects.toThrow();
    expect(await cachedPublic("k", 1000, async () => 2)).toBe(2);
  });
});

// العطل نفسه يعود من أيّ وعدٍ يُحفظ على مستوى الوحدة في كود الخادم: تُحفظ القيمة لا وعدُها.
describe("server modules", () => {
  // يعملان في متصفّح الزائر وحده، والمتصفّح لا يقطع وعداً بين طلبين
  const BROWSER_ONLY = new Set(["src/lib/auth-methods.ts", "src/lib/admin-mfa.ts"]);
  const HELD =
    /^(?:export )?(?:let|const|var) \w+\s*(?::[^=\n]*\bPromise<|=\s*new (?:Weak)?Map<[^\n]*\bPromise<)/m;

  it("keep values, never a promise one request started for another", () => {
    const files = ["src/server.ts", "src/start.ts"];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, e.name);
        if (e.isDirectory()) walk(path);
        else if (/\.ts$/.test(e.name) && !/\.(test|d)\.ts$/.test(e.name)) files.push(path);
      }
    };
    for (const dir of ["src/lib", "src/integrations", "src/routes/api"]) walk(dir);
    expect(files.length).toBeGreaterThan(200);
    const held = files.filter((f) => !BROWSER_ONLY.has(f) && HELD.test(readFileSync(f, "utf8")));
    expect(held).toEqual([]);
    for (const old of [
      "const inflight = new Map<string, Promise<unknown>>();",
      "let serverEntryPromise: Promise<ServerEntry> | undefined;",
    ])
      expect(old).toMatch(HELD);
  });
});
