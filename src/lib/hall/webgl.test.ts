import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { forgetWebGL2, hasWebGL2 } from "./webgl";

const read = (p: string) => readFileSync(resolve(__dirname, "../../..", p), "utf8");

/** a browser whose canvas answers `getContext("webgl2")` with `gl` (null: WebGL refused) */
function browser(gl: "ok" | "refused" | "throws", defined = true) {
  const calls = { canvases: 0, contexts: 0, lost: 0 };
  vi.stubGlobal("window", {});
  if (defined) vi.stubGlobal("WebGL2RenderingContext", class {});
  vi.stubGlobal("document", {
    createElement: () => {
      calls.canvases++;
      return {
        getContext: (kind: string) => {
          expect(kind).toBe("webgl2");
          calls.contexts++;
          if (gl === "throws") throw new Error("blocked");
          if (gl === "refused") return null;
          return {
            getExtension: (name: string) =>
              name === "WEBGL_lose_context" ? { loseContext: () => void calls.lost++ } : null,
          };
        },
      };
    },
  });
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  forgetWebGL2();
});

describe("فحص WebGL: مرّةٌ واحدة، وسياقه يُعاد فوراً", () => {
  it("على الخادم لا يُسأل شيء", () => {
    expect(hasWebGL2()).toBe(false);
  });

  it("متصفّحٌ لا يعرّف WebGL 2: الجواب لا، بلا لوحةٍ ولا سياق", () => {
    const calls = browser("ok", false);
    expect(hasWebGL2()).toBe(false);
    expect(calls).toEqual({ canvases: 0, contexts: 0, lost: 0 });
  });

  it("متصفّحٌ يرسم: سياقٌ واحد يُفتح ويُعاد، والجواب يُحفظ", () => {
    const calls = browser("ok");
    expect(hasWebGL2()).toBe(true);
    expect(hasWebGL2()).toBe(true);
    expect(hasWebGL2()).toBe(true);
    expect(calls).toEqual({ canvases: 1, contexts: 1, lost: 1 });
  });

  it("متصفّحٌ يرفض السياق أو يرميه: الجواب لا، ولا يُعاد السؤال", () => {
    for (const kind of ["refused", "throws"] as const) {
      forgetWebGL2();
      const calls = browser(kind);
      expect(hasWebGL2()).toBe(false);
      expect(hasWebGL2()).toBe(false);
      expect(calls).toEqual({ canvases: 1, contexts: 1, lost: 0 });
    }
  });

  it("التسخين يتخطّى المتصفّح الذي لا يرسم، والصفحة تقرأ الجواب نفسه", () => {
    const preload = read("src/lib/hall/preload.ts");
    expect(preload).toMatch(/if \(typeof window === "undefined" \|\| !hasWebGL2\(\)\) return;/);
    const page = read("src/routes/hall.lazy.tsx");
    expect(page).toContain("if (!hasWebGL2()) {");
    // the one probe lives in `./webgl`: no other file of the route opens a context to ask
    for (const f of ["src/routes/hall.lazy.tsx", "src/routes/hall.tsx", "src/lib/hall/preload.ts"])
      expect(read(f), f).not.toMatch(/getContext\(/);
  });
});

describe("التسخين نفسه", () => {
  it("بلا WebGL لا يُطلب المشهد ولا كتالوج التجربة؛ ومعه يُطلبان", async () => {
    const scene = vi.fn(() => Promise.resolve({}));
    // the trial's catalogue comes through its slot (`@/lib/trial-slots`): mocked here, so this
    // holds with or without the trial's files
    const trial = vi.fn(() => Promise.resolve(null));
    vi.doMock("@/components/hall/hall-scene.js", scene);
    vi.doMock("@/lib/trial-gate", () => ({ TRIAL_ENABLED: true, trialRoute: (p: string) => p }));
    vi.doMock("@/lib/trial-slots", () => ({ trialSlots: { loadHall: trial } }));
    const { warmHall } = await import("./preload");

    browser("refused");
    warmHall({});
    await Promise.resolve();
    expect(scene).not.toHaveBeenCalled();
    expect(trial).not.toHaveBeenCalled();

    forgetWebGL2();
    browser("ok");
    warmHall({ try: 1 });
    await vi.waitFor(() => expect(scene).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(trial).toHaveBeenCalledTimes(1));
    vi.doUnmock("@/components/hall/hall-scene.js");
    vi.doUnmock("@/lib/trial-gate");
    vi.doUnmock("@/lib/trial-slots");
  });
});

describe("ملصق القاعة الثابت: إطارٌ أوّل حقيقيّ، وبديلٌ حين لا يُرسم المشهد", () => {
  it("نقاط المواقع في الملصق = NETWORK_SITES، والمقرّ علامةٌ واحدة منفصلة", async () => {
    const { POSTER_SITES, POSTER_HQ } = await import("@/components/hall/hall-poster.gen");
    const { NETWORK, NETWORK_SITES } = await import("@/data/vision-network");
    expect(POSTER_SITES).toHaveLength(NETWORK_SITES);
    expect(POSTER_HQ[0]).toBe(NETWORK.find((n) => n.hq)!.code);
    expect(new Set(POSTER_SITES.map(([code]) => code))).toEqual(
      new Set(NETWORK.filter((n) => !n.hq).map((n) => n.code)),
    );
  });

  it("الملصق بلا أرقامٍ نموذجية، صغيرٌ مضغوطاً، وفي حزمة القاعة وحدها", async () => {
    const { gzipSync } = await import("node:zlib");
    const gen = read("src/components/hall/hall-poster.gen.ts");
    const svg = read("src/components/hall/HallPoster.tsx");
    expect(gzipSync(gen).length + gzipSync(svg).length).toBeLessThanOrEqual(25 * 1024);
    // only the network is real in /hall: no simulated figure or sample source reaches the poster
    expect(gen + svg).not.toMatch(/\bsim\b|hall\/live/);
    // width and height are set, so the box holds before the styles and the scene
    expect(svg).toMatch(/width=\{POSTER_W\}/);
    expect(svg).toMatch(/height=\{POSTER_H\}/);
    for (const f of ["src/routes/__root.tsx", "src/routes/hall.tsx", "src/lib/hall/preload.ts"])
      expect(read(f)).not.toContain("HallPoster");
    expect(read("src/routes/hall.lazy.tsx")).toContain('from "@/components/hall/HallPoster"');
  });

  it("الصفحة: الملصق تحت اللوحة من أوّل رسم، ويخرج متلاشياً عند الجاهزية", () => {
    const page = read("src/routes/hall.lazy.tsx");
    const css = read("src/components/hall/hall.css");
    const at = page.indexOf("<HallPoster");
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(page.indexOf('<canvas id="gl"'));
    // not gated on the state: the wrapper only hides it from assistive tech once the scene is up
    expect(page.slice(at - 200, at)).toContain(
      '<div className="hall-poster-wrap" aria-hidden={state === "ready" || undefined}>',
    );
    expect(page).toContain("label={c.poster(formatCount(NETWORK_SITES, locale))}");
    expect(css).toMatch(/\.hall\[data-state="ready"\] \.hall-poster-wrap \{\s*opacity: 0;/);
    expect(css).toMatch(
      /prefers-reduced-motion: reduce\) \{\s*\.hall-poster-wrap \{\s*transition: none;/,
    );
  });

  it("بلا WebGL أو حين يفشل تحميل المشهد: النصّ والرابط وقائمة الدول روابطَ عادية", () => {
    const page = read("src/routes/hall.lazy.tsx");
    expect(page).toMatch(/if \(!hasWebGL2\(\)\) \{\s*setState\("unsupported"\);/);
    expect(page).toMatch(/\.catch\(\(\) => setState\("unsupported"\)\)/);
    const branch = page.slice(
      page.indexOf('state === "unsupported" ?'),
      page.indexOf('className="gate-actions"'),
    );
    expect(branch).toContain("{c.unsupportedLink}</Link>");
    expect(branch).toContain("NETWORK.map((n)");
    expect(branch).toContain(
      '<Link to="/vision/network">{locale === "ar" ? n.name.ar : n.name.en}</Link>',
    );
  });

  it("القاعة بعد الدخول عالمٌ ليليٌّ واحد، والبوّابة وحدها تتبع السمة: الجذر يعلن color-scheme (A11)", () => {
    const page = read("src/routes/hall.lazy.tsx");
    const css = read("src/components/hall/hall.css");
    expect(page).toContain("The hall itself is one night world, whatever the visitor's theme");
    expect(page).toMatch(/\.hall\{[^}]*color-scheme:dark\}/);
    expect(css).toContain("One night world");
    expect(css).toMatch(/\.hall \{[^}]*color-scheme: dark;/);
  });
});
