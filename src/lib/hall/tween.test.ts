import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

// motion's clock runs on animation frames: give the node test runner one before it loads
vi.hoisted(() => {
  const g = globalThis as { requestAnimationFrame?: (cb: (t: number) => void) => unknown };
  g.requestAnimationFrame ??= (cb) => setTimeout(() => cb(performance.now()), 4);
});
// @ts-expect-error plain JS module shared with the hall scene
import * as tween from "../../components/hall/tween.js";

const ROOT = resolve(__dirname, "../../..");
const flush = () => new Promise((r) => setTimeout(r, 0));

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(m?[jt]sx?)$/.test(name)) out.push(p);
  }
  return out;
}

describe("the hall animates on motion only", () => {
  it("no source file imports gsap, and package.json does not depend on it", () => {
    const offenders = [...files(join(ROOT, "src")), ...files(join(ROOT, "scripts"))].filter((p) =>
      /from\s+["']gsap(\/[^"']*)?["']|import\(\s*["']gsap|require\(\s*["']gsap/.test(
        readFileSync(p, "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect({ ...pkg.dependencies, ...pkg.devDependencies }).not.toHaveProperty("gsap");
  });

  it("the scene reaches animation only through the tween port", () => {
    const scene = readFileSync(join(ROOT, "src/components/hall/hall-scene.js"), "utf8");
    expect(scene).toContain('import * as tween from "./tween.js"');
    expect(scene).not.toMatch(/\bgsap\./);
    // the cursor ring follows by a lerp in the render loop, not a tween per pointer event
    expect(scene).not.toMatch(/tween\.to\(cur,/);
    const port = readFileSync(join(ROOT, "src/components/hall/tween.js"), "utf8");
    expect(port).toMatch(/from "motion"/);
  });
});

describe("tween port", () => {
  afterEach(() => tween.killAll());

  it("knows every ease the scene names, with GSAP's curves", () => {
    const scene = readFileSync(join(ROOT, "src/components/hall/hall-scene.js"), "utf8");
    const names = new Set([...scene.matchAll(/ease(?:\s*=|:)\s*"([^"]+)"/g)].map((m) => m[1]));
    expect(names.size).toBeGreaterThan(10);
    for (const n of names) {
      const f = tween.easeOf(n);
      expect(f(0), n).toBeCloseTo(0, 6);
      expect(f(1), n).toBeCloseTo(1, 6);
    }
    expect(tween.easeOf("power2.out")(0.5)).toBeCloseTo(1 - 0.5 ** 3, 6);
    expect(tween.easeOf("expo.in")(0.5)).toBeCloseTo(2 ** -5, 6);
    expect(tween.easeOf("sine.inOut")(0.5)).toBeCloseTo(0.5, 6);
    // back.out overshoots before it settles
    const back = tween.easeOf("back.out(2)") as (p: number) => number;
    expect(Math.max(...[0.5, 0.6, 0.7, 0.8].map(back))).toBeGreaterThan(1);
  });

  it("set writes at once; a zero-length tween finishes and calls back", () => {
    const o = { v: 0 };
    tween.set(o, { v: 3 });
    expect(o.v).toBe(3);
    let done = 0;
    tween.to(o, { v: 7, duration: 0, onComplete: () => done++ });
    expect(o.v).toBe(7);
    expect(done).toBe(1);
  });

  it("reduced motion lands every tween on its end state, yoyo included", () => {
    tween.reducedMotion(true);
    const a = { v: 0 },
      b = { v: 1 },
      c = { v: 5 };
    tween.to(a, { v: 10, duration: 2 });
    tween.fromTo(b, { v: 0 }, { v: 4, duration: 1, yoyo: true, repeat: 1 });
    tween.to(c, { v: 9, duration: 2, yoyo: true, repeat: -1 });
    expect(a.v).toBe(10);
    expect(b.v).toBe(0);
    expect(c.v).toBe(9);
    expect(tween.activeCount()).toBe(0);
  });

  it("a timeline runs its steps in order, settles and reports it", async () => {
    tween.reducedMotion(true);
    const o = { v: 0 },
      seen: number[] = [];
    let complete = false;
    const tl = tween.timeline({ onComplete: () => (complete = true) });
    tl.to(o, { v: 1, duration: 0.5 })
      .add(() => seen.push(o.v))
      .to(o, { v: 2, duration: 0.5 }, "<0.1")
      .add(() => seen.push(o.v), 0);
    expect(tl.isActive()).toBe(true);
    for (let i = 0; i < 100 && !complete; i++) await new Promise((r) => setTimeout(r, 10));
    expect(complete).toBe(true);
    expect(tl.isActive()).toBe(false);
    expect(o.v).toBe(2);
    expect(seen.length).toBe(2);
  });

  it("chained steps start from where the previous one ended", async () => {
    const o = { v: 0 },
      starts: number[] = [];
    let complete = false;
    tween
      .timeline({ onComplete: () => (complete = true) })
      .to(o, { v: 1, duration: 0.05, ease: "none" })
      .to(o, { v: 0.5, duration: 0.05, ease: "none", onStart: () => starts.push(o.v) });
    for (let i = 0; i < 100 && !complete; i++) await new Promise((r) => setTimeout(r, 10));
    expect(complete).toBe(true);
    expect(starts[0]).toBeGreaterThan(0.9);
    expect(o.v).toBe(0.5);
  });

  it("killAll cancels delayed calls and timelines, so nothing fires after dispose", async () => {
    let fired = 0;
    tween.delayedCall(0, () => fired++);
    const tl = tween.timeline();
    tl.add(() => fired++, 0);
    tween.killAll();
    await flush();
    expect(fired).toBe(0);
    expect(tl.isActive()).toBe(false);
    expect(tween.activeCount()).toBe(0);
  });

  it("overwrite stops earlier tweens of the same target", () => {
    const o = { v: 0 };
    const first = tween.to(o, { v: 1, duration: 5 });
    tween.to(o, { v: 2, duration: 5, overwrite: true });
    expect(first.isActive()).toBe(false);
  });
});
