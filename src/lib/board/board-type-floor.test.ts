import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CAPTION_PX, LABEL_PX } from "@/lib/board/draw";

/**
 * The type floor on the waiting board, as `hall-type-floor` for the hall: nothing under 13px.
 * Canvas text uses the two named sizes only, and the board's components use the type tokens,
 * never an arbitrary `text-[…]` size.
 */
const files = ["src/lib/board", "src/components/board"].flatMap((d) =>
  readdirSync(d)
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"))
    .map((f) => join(d, f)),
);

describe("board type floor", () => {
  it("draws captions at 13px and labels at 14px", () => {
    expect(CAPTION_PX).toBeGreaterThanOrEqual(13);
    expect(LABEL_PX).toBeGreaterThanOrEqual(13);
  });
  it("sets no canvas font size under 13px and no literal size at all", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      const sizes = [...src.matchAll(/font\s*=\s*`[^`]*?(\d+(?:\.\d+)?)px/g)].map((m) =>
        Number(m[1]),
      );
      expect(sizes, f).toEqual([]);
    }
  });
  it("uses type tokens only", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/text-\[\d|text-(xs|sm|base|lg|xl)\b|font-mono/);
    }
  });
  it("puts no name, photo or amount on a tile and no urgency in the copy", () => {
    const copy = ["board.copy.ts", "board-links.copy.ts"]
      .map((f) => readFileSync(`src/components/board/${f}`, "utf8"))
      .join("\n");
    expect(copy).not.toMatch(/آخر فرصة|عاجل|سارع|ينفد|last chance|hurry|urgent|running out/i);
    const draw = readFileSync("src/lib/board/draw.ts", "utf8");
    expect(draw).not.toMatch(/\.name\b|photo|amount|tile\.need|\.funded/);
  });
});
