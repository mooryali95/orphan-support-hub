import { describe, expect, it } from "vitest";

import { boardRegionOf, buildBoard, fitsLabel, squarify } from "@/lib/try-board";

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

  it("groups waiting children by region then country, sized by remaining need", () => {
    const regions = buildBoard([
      kid("s1", "SN", 0, 10),
      kid("s2", "SN", 40, 30),
      kid("s3", "SN", 90, 20),
      kid("full", "SN", 100, 400),
      kid("e1", "EG", 20, 50),
      kid("a1", "AL", 0, 5),
      kid("s1", "SN", 0, 10),
    ]);
    expect(regions.map((r) => r.id)).toEqual(["africa", "europe", "mena"]);
    const sn = regions[0]!.countries[0]!;
    expect(sn.value).toBe(100 + 60 + 10);
    expect(sn.tiles.map((t) => [t.id, t.mark])).toEqual([
      ["s2", "longest"],
      ["s3", undefined],
      ["s1", "newest"],
    ]);
    expect(sn.partial).toBe(2);
    expect(regions[2]!.value).toBe(80);
    expect(regions[0]!.children).toBe(3);
  });

  it("maps codes to regions", () => {
    expect(boardRegionOf("eg")).toBe("mena");
    expect(boardRegionOf("BR")).toBe("americas");
    expect(boardRegionOf("PK")).toBe("asia");
  });

  it("fits a label only when the full name fits", () => {
    expect(fitsLabel("Senegal", { w: 80, h: 50 })).toBe(true);
    expect(fitsLabel("Antigua and Barbuda", { w: 80, h: 50 })).toBe(false);
    expect(fitsLabel("Senegal", { w: 200, h: 20 })).toBe(false);
  });

  it("handles empty input", () => {
    expect(buildBoard([])).toEqual([]);
  });
});
