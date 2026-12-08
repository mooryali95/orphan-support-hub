import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Type floor in the hall: nothing under 13px (`text-caption`), as on every other page (AGENTS.md
 * type system). Every px size in a `font-size` or `font` declaration, clamp bounds included, is
 * checked, so a later edit cannot slip a 12px label back in.
 */
const css = readFileSync("src/components/hall/hall.css", "utf8");

/** every px figure used as a font size, with its line number */
function fontPx(src: string): { line: number; px: number }[] {
  const out: { line: number; px: number }[] = [];
  const re = /font(?:-size)?\s*:\s*([^;]+);/g;
  for (const m of src.matchAll(re)) {
    const line = src.slice(0, m.index).split("\n").length;
    // in the `font` shorthand only the size (before an optional /line-height) counts
    for (const n of m[1]!.matchAll(/(\d+(?:\.\d+)?)px/g)) {
      const before = m[1]!.slice(0, n.index);
      if (/\/\s*$/.test(before)) continue; // a line-height after the slash
      out.push({ line, px: Number(n[1]) });
    }
  }
  return out;
}

describe("hall.css type floor", () => {
  it("finds the font sizes it checks", () => {
    expect(fontPx(css).length).toBeGreaterThan(20);
  });

  it("never sets a font size under 13px", () => {
    const small = fontPx(css).filter((f) => f.px < 13);
    expect(small, JSON.stringify(small)).toEqual([]);
  });

  it("the guard itself catches a small size", () => {
    expect(fontPx(".a { font-size: 12.5px; }\n.b { font: 11px/1.4 x; }")).toEqual([
      { line: 1, px: 12.5 },
      { line: 2, px: 11 },
    ]);
  });
});
