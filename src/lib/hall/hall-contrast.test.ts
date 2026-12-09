import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Text contrast in the hall (WCAG AA, 4.5:1 for body text): the panels' glass sits over a moving
 * 3D scene that axe cannot measure, so the tokens are checked here against the worst backdrop,
 * the glass laid over the scene's brightest colour (ivory). Body text, muted text («mist») and
 * the chips must each clear 4.5:1 there.
 */
const css = readFileSync("src/components/hall/hall.css", "utf8");

type RGB = [number, number, number];
const IVORY: RGB = [246, 239, 226];

function rgba(src: string): { c: RGB; a: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(src.trim());
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return { c: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const m = /rgba?\(([^)]+)\)/.exec(src)!;
  const [r, g, b, a = "1"] = m[1]!.split(",").map((s) => s.trim());
  return { c: [Number(r), Number(g), Number(b)], a: Number(a) };
}
const LIGHT_AT = css.indexOf("html:not(.dark):not(.theme-auto) .hall {");
/** the night hall's rules (before the light theme) and the light theme's own block */
const NIGHT = css.slice(0, LIGHT_AT);
const LIGHT = css.slice(LIGHT_AT, css.indexOf("}", LIGHT_AT));
/** the value a token ends on in that part of the sheet (the cascade's last declaration) */
function token(src: string, name: string): string {
  const all = [...src.matchAll(new RegExp(`${name}:\\s*([^;]+);`, "g"))];
  return all[all.length - 1]![1]!;
}
const over = (top: { c: RGB; a: number }, under: RGB): RGB =>
  top.c.map((v, i) => v * top.a + under[i]! * (1 - top.a)) as RGB;
function lum([r, g, b]: RGB): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a: RGB, b: RGB): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const THEMES = [
  // the night hall's glass over the scene's brightest colour
  { name: "night", src: NIGHT, under: IVORY },
  // the light hall's glass over the night scene's darkest colour
  { name: "light", src: LIGHT, under: [24, 7, 12] as RGB },
];

describe("hall text contrast over the scene", () => {
  it("finds the light theme block", () => {
    expect(LIGHT_AT).toBeGreaterThan(0);
  });

  for (const t of THEMES) {
    const bg = over(rgba(token(t.src, "--glass")), t.under);
    it(`${t.name}: body and muted text clear 4.5:1 on the glass`, () => {
      expect(ratio(rgba(token(t.src, "--ivory")).c, bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(over(rgba(token(t.src, "--mist")), bg), bg)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("night: champagne accents clear 4.5:1 on the glass", () => {
    const bg = over(rgba(token(NIGHT, "--glass")), IVORY);
    expect(ratio(rgba(token(NIGHT, "--champagne")).c, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("no text in the night hall is fainter ivory than the mist token", () => {
    const faint = [...NIGHT.matchAll(/\n\s*color:\s*rgba\(246, 239, 226, (0\.\d+)\)/g)].filter(
      (m) => Number(m[1]) < 0.78,
    );
    expect(faint.map((m) => m[0].trim())).toEqual([]);
  });
});
