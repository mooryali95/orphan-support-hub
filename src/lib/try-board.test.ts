import { describe, expect, it } from "vitest";

import { GIVING_TRACKS } from "@/config/giving-tracks";
import {
  boardRegionOf,
  buildBoard,
  buildBoardModel,
  fitsLabel,
  NEED_AREA_CAP,
  squarify,
} from "@/lib/try-board";
import { boardGroups } from "@/lib/try-board-groups";
import { boardNeeds } from "@/lib/try-board-needs";
import { TRY_CHILDREN } from "@/lib/try-demo";
import { TRY_GROUP_SIZE, TRY_PLACES } from "@/lib/try-places";
import { WORLD_CHILDREN, WORLD_EXTRA_CHILDREN } from "@/lib/try-world";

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
    age: 9,
    funded,
    waitingDays,
  });

  it("groups waiting children by region then country, one equal tile each", () => {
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
    expect(sn.value).toBe(3);
    expect(sn.tiles.every((t) => t.value === 1)).toBe(true);
    expect(sn.tiles.map((t) => [t.id, t.mark])).toEqual([
      ["s2", "longest"],
      ["s3", undefined],
      ["s1", "newest"],
    ]);
    expect(sn.partial).toBe(2);
    expect(regions[2]!.value).toBe(1);
    expect(regions[0]!.count).toBe(3);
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

describe("board model (phase A: three doors)", () => {
  const children = [...TRY_CHILDREN, ...WORLD_CHILDREN, ...WORLD_EXTRA_CHILDREN];
  const model = buildBoardModel({
    children,
    groups: boardGroups(TRY_PLACES),
    groupSize: TRY_GROUP_SIZE,
    needs: boardNeeds(TRY_PLACES),
  });
  const tiles = (k: (typeof GIVING_TRACKS)[number]) =>
    model.kinds[k].regions.flatMap((r) => r.countries.flatMap((c) => c.tiles));

  it("gives every waiting child the same area, whatever remains of the need", () => {
    const kids = tiles("monthly");
    expect(kids.length).toBeGreaterThan(100);
    expect(new Set(kids.map((t) => t.value))).toEqual(new Set([1]));
    const placed = squarify(
      kids.map((k) => ({ id: k.id, value: k.value })),
      { x: 0, y: 0, w: 900, h: 700 },
    );
    const first = placed[0]!.w * placed[0]!.h;
    for (const r of placed) expect(r.w * r.h).toBeCloseTo(first, 6);
  });

  it("holds three doors with their own units and no figure across them", () => {
    expect(Object.keys(model)).toEqual(["kinds"]);
    expect(Object.keys(model.kinds).sort()).toEqual([...GIVING_TRACKS].sort());
    expect(model.kinds.monthly.unit).toBe("child");
    expect(model.kinds.qualification.unit).toBe("seat");
    expect(model.kinds.in_kind.unit).toBe("item");
    for (const k of GIVING_TRACKS) {
      const door = model.kinds[k];
      expect(door.tiles).toBeGreaterThan(0);
      expect(door.total).toBe(tiles(k).reduce((s, t) => s + t.count, 0));
      for (const t of tiles(k)) expect(t.kind).toBe(k);
      expect(Object.keys(door).sort()).toEqual(["kind", "regions", "tiles", "total", "unit"]);
    }
  });

  it("sizes a group by its unfunded seats and hides full groups", () => {
    for (const t of tiles("qualification")) {
      expect(t.value).toBe(t.count);
      expect(t.count).toBeGreaterThan(0);
      expect(t.count).toBeLessThanOrEqual(TRY_GROUP_SIZE);
    }
    expect(tiles("qualification").length).toBeLessThan(TRY_PLACES.length);
  });

  it("caps a need's area and keeps its full figure", () => {
    const needs = tiles("in_kind");
    for (const t of needs) expect(t.value).toBe(Math.min(t.count, NEED_AREA_CAP));
    expect(needs.some((t) => t.count > NEED_AREA_CAP)).toBe(true);
  });

  it("draws the same board on every load", () => {
    expect(boardGroups(TRY_PLACES)).toEqual(boardGroups(TRY_PLACES));
    expect(boardNeeds(TRY_PLACES)).toEqual(boardNeeds(TRY_PLACES));
  });
});

describe("board copy (no sum across doors, no urgency)", () => {
  it("never states a figure that adds the doors together", async () => {
    const { readFileSync } = await import("node:fs");
    const src =
      readFileSync("src/components/board/WaitingBoard.tsx", "utf8") +
      readFileSync("src/components/board/board.copy.ts", "utf8");
    expect(src).not.toMatch(/طفلاً ومقعداً|children, seats and|grandTotal|allTotal/);
    expect(src).not.toMatch(/آخر فرصة|عاجل|سارع|last chance|hurry|urgent/i);
  });
});
