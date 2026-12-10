import { describe, expect, it } from "vitest";

import { BOARD_MIN_GROUP, buildBoard, OTHER, squarify } from "@/lib/try-board";

const box = { x: 0, y: 0, w: 600, h: 400 };
const area = (r: { w: number; h: number }) => r.w * r.h;

describe("squarify", () => {
  it("returns nothing for empty input or zero values", () => {
    expect(squarify([], box)).toEqual([]);
    expect(squarify([{ id: "a", value: 0 }], box)).toEqual([]);
    expect(squarify([{ id: "a", value: 3 }], { ...box, w: 0 })).toEqual([]);
  });

  it("fills the box with areas proportional to value and no overlap", () => {
    const items = [6, 6, 4, 3, 2, 2, 1].map((v, i) => ({ id: `k${i}`, value: v }));
    const out = squarify(items, box);
    expect(out).toHaveLength(items.length);
    const total = out.reduce((s, r) => s + area(r), 0);
    expect(total).toBeCloseTo(box.w * box.h, 3);
    for (const r of out) {
      expect(area(r)).toBeCloseTo((r.value / 24) * box.w * box.h, 3);
      expect(r.x).toBeGreaterThanOrEqual(-1e-9);
      expect(r.x + r.w).toBeLessThanOrEqual(box.w + 1e-9);
      expect(r.y + r.h).toBeLessThanOrEqual(box.h + 1e-9);
    }
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!;
        const b = out[j]!;
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        expect(ox > 1e-6 && oy > 1e-6).toBe(false);
      }
  });

  it("is deterministic and puts the biggest block at the right (RTL)", () => {
    const items = [
      { id: "b", value: 2 },
      { id: "a", value: 9 },
      { id: "c", value: 2 },
    ];
    const one = squarify(items, box);
    const first = one[0]!;
    expect(squarify([...items].reverse(), box)).toEqual(one);
    expect(first.id).toBe("a");
    expect(first.x + first.w).toBeCloseTo(box.w, 6);
    expect(first.y).toBe(0);
  });

  it("respects the box offset", () => {
    const [r] = squarify([{ id: "a", value: 1 }], { x: 10, y: 20, w: 50, h: 30 });
    expect(r).toMatchObject({ x: 10, y: 20, w: 50, h: 30 });
  });
});

describe("buildBoard", () => {
  const kid = (id: string, co: string, funded: number, waitingDays: number) => ({
    id,
    co,
    need: 100,
    funded,
    waitingDays,
  });

  it("keeps only waiting children and merges small countries into other", () => {
    const big = Array.from({ length: BOARD_MIN_GROUP }, (_, i) =>
      kid(`a${i}`, "SN", i % 2 ? 30 : 0, 10 + i),
    );
    const groups = buildBoard([
      ...big,
      kid("full", "SN", 100, 400),
      kid("x1", "AL", 0, 5),
      kid("x2", "EG", 20, 50),
      kid("a0", "SN", 0, 10),
    ]);
    expect(groups.map((g) => g.id)).toEqual(["SN", OTHER]);
    const sn = groups[0]!;
    expect(sn.tiles).toHaveLength(BOARD_MIN_GROUP);
    expect(sn.waiting + sn.partial).toBe(BOARD_MIN_GROUP);
    expect(sn.tiles[0]).toMatchObject({ id: "a4", mark: "longest" });
    expect(sn.tiles.at(-1)).toMatchObject({ id: "a0", mark: "newest" });
    expect(groups[1]?.codes).toEqual(["AL", "EG"]);
  });

  it("handles empty input", () => {
    expect(buildBoard([])).toEqual([]);
  });
});
