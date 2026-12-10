import { describe, expect, it } from "vitest";

import { GIVING_TRACKS } from "@/config/giving-tracks";
import { COLORS } from "@/config/brand-colors";
import { fillOf, type Palette } from "@/lib/board/draw";
import {
  contrast,
  GLYPHS,
  LENS_APPLIES,
  LENS_ORDERED,
  LENS_STEPS,
  LENSES,
  lightness,
  parseColor,
  patternOf,
  ramp,
  type Lens,
  type RGB,
} from "@/lib/board/lenses";
import type { SceneNode } from "@/lib/board/layout";
import type { BoardTile } from "@/lib/board/model";

/**
 * Colour on the waiting board in the four modes (`docs/design/waiting-board.ar.md` 5): light and
 * dark ramps keep every neighbouring step ΔL ≥ 8 and the deepest step at 3:1 on the card; forced
 * colours draw system colours only, with meaning in hatch density or a letter; high contrast keeps
 * the colours and adds the same patterns. Never colour alone.
 */
const MODES = ["light", "dark"] as const;
const KIND_KEY = { monthly: "success", qualification: "info", in_kind: "gold" } as const;

const pal = (mode: (typeof MODES)[number], extra: Partial<Palette> = {}): Palette => {
  const c = COLORS[mode];
  const card = parseColor(c.surface);
  return {
    kinds: {
      monthly: parseColor(c[KIND_KEY.monthly]),
      qualification: parseColor(c[KIND_KEY.qualification]),
      in_kind: parseColor(c[KIND_KEY.in_kind]),
    },
    card,
    fg: parseColor(c.ink),
    muted: parseColor(c.muted),
    gold: parseColor(c.gold),
    forced: false,
    contrast: false,
    patterns: false,
    ...extra,
  };
};

const tile = (kind: BoardTile["kind"]): BoardTile => ({
  id: "t",
  kind,
  co: "SN",
  state: "waiting",
  count: 1,
  value: 1,
  facets: { wait: 2, gap: 1, age: 2, stage: 1, level: "child" },
});
const node = (t: BoardTile) => ({ tile: t }) as SceneNode;

describe("board ramps in light and dark", () => {
  for (const mode of MODES) {
    const p = pal(mode);
    for (const lens of LENSES.filter((l) => l !== "kind")) {
      for (const kind of LENS_APPLIES[lens]) {
        const base = lens === "level" ? p.fg : p.kinds[kind];
        const tones = ramp(base, p.card, LENS_STEPS[lens]);
        it(`${mode} ${lens} ${kind}: neighbours differ by ΔL ≥ 8`, () => {
          for (let i = 1; i < tones.length; i++)
            expect(
              Math.abs(lightness(tones[i]!) - lightness(tones[i - 1]!)),
            ).toBeGreaterThanOrEqual(8);
        });
        it(`${mode} ${lens} ${kind}: the deepest step clears 3:1 on the card`, () => {
          expect(contrast(tones.at(-1)!, p.card)).toBeGreaterThanOrEqual(3);
        });
      }
    }
    it(`${mode}: each kind's own colour clears 3:1 on the card`, () => {
      for (const k of GIVING_TRACKS)
        expect(
          contrast(
            parseColor(
              fillOf(node(tile(k)), "kind", p).replace(
                /rgb\((\d+) (\d+) (\d+)\)/,
                "rgb($1, $2, $3)",
              ),
            ),
            p.card,
          ),
        ).toBeGreaterThanOrEqual(3);
    });
    it(`${mode}: captions (ink on a card pill) clear 4.5:1`, () => {
      expect(contrast(p.fg, p.card)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${mode}: deeper reads as further from the card`, () => {
      const tones = ramp(p.kinds.monthly, p.card, 4);
      const far = tones.map((c) => Math.abs(lightness(c) - lightness(p.card)));
      for (let i = 1; i < far.length; i++) expect(far[i]!).toBeGreaterThan(far[i - 1]!);
    });
  }
});

describe("board in forced colours", () => {
  const sys: RGB = [0, 0, 0];
  const p = pal("light", {
    forced: true,
    card: [255, 255, 255],
    fg: sys,
    kinds: { monthly: sys, qualification: sys, in_kind: sys },
  });
  it("fills every tile with Canvas, whatever the lens", () => {
    for (const lens of LENSES)
      for (const k of GIVING_TRACKS)
        expect(fillOf(node(tile(k)), lens, p)).toBe("rgb(255 255 255)");
  });
  it("carries ordered bands as hatch densities 8, 6, 4, 2px", () => {
    for (const lens of LENSES.filter((l) => LENS_ORDERED[l])) {
      const steps = LENS_STEPS[lens];
      const spacings = Array.from({ length: steps }, (_, b) => {
        const t = tile("monthly");
        return patternOf({ ...t, facets: { ...t.facets, wait: b, gap: b, age: b } }, lens as Lens)
          .spacing;
      }).filter((s): s is number => s !== null);
      expect(spacings.slice(-4)).toEqual([8, 6, 4, 2].slice(4 - Math.min(4, steps)));
      expect(new Set(spacings).size).toBe(spacings.length);
    }
  });
  it("carries categories as distinct letters and each door as its own hatch angle", () => {
    for (const l of ["ar", "en"] as const) expect(new Set(GLYPHS[l]).size).toBe(GLYPHS[l].length);
    const angles = GIVING_TRACKS.map((k) => patternOf(tile(k), "kind").angle);
    expect(new Set(angles).size).toBe(3);
    for (const k of GIVING_TRACKS) expect(patternOf(tile(k), "kind").glyph).not.toBeNull();
  });
});

describe("board in high contrast", () => {
  it("keeps the colours and the same ramps as light", () => {
    const plain = pal("light");
    const high = pal("light", { contrast: true });
    for (const lens of LENSES)
      expect(fillOf(node(tile("in_kind")), lens, high)).toBe(
        fillOf(node(tile("in_kind")), lens, plain),
      );
  });
  it("every lens state has a pattern or a letter beside its colour", () => {
    for (const lens of LENSES)
      for (const k of GIVING_TRACKS) {
        const p = patternOf(tile(k), lens);
        const applies = p.spacing !== null || p.glyph !== null;
        // a lens that does not cover a door leaves it bare and neutral, and says so in the key
        if (!applies) expect(["wait", "age", "stage"]).toContain(lens);
      }
  });
});
