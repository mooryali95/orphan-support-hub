import { describe, expect, it } from "vitest";

import { GIVING_TRACKS } from "@/config/giving-tracks";
import {
  between,
  clampCamera,
  fitRect,
  HOME,
  levelOf,
  MAX_ZOOM,
  moveMs,
  toScreen,
  zoomAt,
} from "@/lib/board/camera";
import { drawScene, type Palette } from "@/lib/board/draw";
import { buildGrid, hitTest } from "@/lib/board/hit";
import { layoutScene } from "@/lib/board/layout";
import { ageBand, bandOf, gapBand, groupStage, waitBand } from "@/lib/board/lenses";
import { arrange, door, type BoardDoor, type BoardTile } from "@/lib/board/model";

const CODES = ["SN", "PK", "LK", "TH", "SD", "EG", "AL", "ID", "BR", "AU", "KE", "MA"];

/** a synthetic door of `n` equal tiles spread over the codes above */
function makeDoor(kind: BoardTile["kind"], n: number): BoardDoor {
  const tiles: BoardTile[] = Array.from({ length: n }, (_, i) => ({
    id: `${kind}-${i}`,
    kind,
    co: CODES[i % CODES.length]!,
    state: i % 3 ? "waiting" : "partial",
    count: 1,
    value: 1,
    waitingDays: (i * 37) % 500,
    ...(i % 50 === 0 ? { mark: "longest" as const } : {}),
    facets: {
      wait: waitBand((i * 37) % 500),
      gap: i % 4,
      age: i % 4,
      stage: i % 3,
      level: "child",
    },
  }));
  return door(kind, "child", arrange(tiles));
}

const view = { w: 1200, h: 700 };

describe("board layout and hit test", () => {
  const scene = layoutScene(
    GIVING_TRACKS.map((k) => makeDoor(k, 300)),
    view.w,
    view.h,
  );
  it("gives each door its own equal rectangle with a gap, first door on the right", () => {
    const doors = scene.doors.map((i) => scene.nodes[i]!);
    expect(new Set(doors.map((d) => Math.round(d.w))).size).toBe(1);
    expect(doors[0]!.x).toBeGreaterThan(doors[1]!.x);
    expect(doors[0]!.x - (doors[1]!.x + doors[1]!.w)).toBeCloseTo(16, 6);
  });
  it("finds the tile under a point, and the country between tiles", () => {
    for (const i of scene.tiles.filter((_, k) => k % 97 === 0)) {
      const n = scene.nodes[i]!;
      expect(hitTest(buildGrid(scene), n.x + n.w / 2, n.y + n.h / 2)).toBe(i);
    }
    const grid = buildGrid(scene);
    expect(hitTest(grid, -5, 10)).toBe(-1);
    const gapX = scene.nodes[scene.doors[1]!]!.x + scene.nodes[scene.doors[1]!]!.w + 8;
    expect(scene.nodes[hitTest(grid, gapX, 100)]).toBeUndefined();
  });
});

describe("board camera", () => {
  it("stays between ×1 and ×24 and never shows a margin beyond the board", () => {
    expect(clampCamera({ s: 0.2, tx: 50, ty: 50 }, view)).toEqual(HOME);
    const c = zoomAt(HOME, 100, 600, 350, view);
    expect(c.s).toBe(MAX_ZOOM);
    expect(c.tx).toBeLessThanOrEqual(0);
    expect(c.tx).toBeGreaterThanOrEqual(view.w - view.w * c.s);
  });
  it("keeps the zoom point still", () => {
    const c = zoomAt(HOME, 2, 300, 200, view);
    expect(300 - c.tx).toBeCloseTo(300 * 2, 6);
  });
  it("fits a rectangle centred", () => {
    const c = fitRect({ x: 100, y: 100, w: 100, h: 50 }, view, 0);
    const r = toScreen(c, { x: 100, y: 100, w: 100, h: 50 });
    expect(r.x + r.w / 2).toBeCloseTo(600, 3);
    expect(r.y + r.h / 2).toBeCloseTo(350, 3);
    expect(Math.max(r.w / 1200, r.h / 700)).toBeCloseTo(1, 6);
  });
  it("reads the semantic level from the tile's size on screen", () => {
    expect([5, 6, 39, 40, 119, 120].map(levelOf)).toEqual([0, 1, 1, 2, 2, 3]);
  });
  it("moves in 480ms, and not at all under reduced motion", () => {
    expect(moveMs(false)).toBe(480);
    expect(moveMs(true)).toBe(0);
    const to = { s: 4, tx: -800, ty: -300 };
    expect(between(HOME, to, 1).s).toBeCloseTo(4, 6);
    expect(between(HOME, to, 0)).toEqual({ s: 1, tx: -0, ty: -0 });
  });
});

describe("board lenses", () => {
  it("bands by the spec's scales", () => {
    expect([0, 29, 30, 89, 90, 179, 180, 364, 365].map(waitBand)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3, 4,
    ]);
    expect([0.01, 0.25, 0.26, 0.5, 0.51, 0.75, 0.76, 1].map(gapBand)).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
    expect([0, 5, 6, 9, 10, 13, 14, 17].map(ageBand)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect([1, 3, 6].map((s) => groupStage(s, 6))).toEqual([0, 1, 2]);
  });
  it("leaves a door the lens does not cover without a band", () => {
    const t = makeDoor("in_kind", 1).regions[0]!.countries[0]!.tiles[0]!;
    expect(bandOf(t, "age")).toBeNull();
    expect(bandOf(t, "wait")).toBeNull();
    expect(bandOf(t, "gap")).not.toBeNull();
  });
});

describe("board frame", () => {
  it("draws 2,000 tiles in under 6ms", () => {
    const scene = layoutScene([makeDoor("monthly", 2000)], view.w, view.h);
    const noop = () => {};
    const ctx = new Proxy(
      { measureText: () => ({ width: 60 }) },
      { get: (o, k) => (k in o ? o[k as keyof typeof o] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
    const pal: Palette = {
      kinds: { monthly: [46, 107, 80], qualification: [47, 92, 122], in_kind: [168, 132, 67] },
      card: [255, 255, 255],
      fg: [34, 19, 26],
      muted: [106, 89, 96],
      gold: [168, 132, 67],
      forced: false,
      contrast: false,
      patterns: false,
    };
    const text = {
      font: "x",
      rtl: true,
      locale: "ar" as const,
      label: () => "إقليم",
      caption: () => ["سطر"],
    };
    for (const lens of ["kind", "wait"] as const)
      drawScene(ctx, scene, HOME, view.w, view.h, lens, pal, text);
    const runs: number[] = [];
    for (let i = 0; i < 15; i++) {
      const t0 = performance.now();
      drawScene(
        ctx,
        scene,
        { s: 1 + i * 0.1, tx: -i * 10, ty: -i * 5 },
        view.w,
        view.h,
        "gap",
        pal,
        text,
      );
      runs.push(performance.now() - t0);
    }
    runs.sort((a, b) => a - b);
    expect(scene.tiles.length).toBe(2000);
    expect(runs[Math.floor(runs.length / 2)]!).toBeLessThan(6);
  });
});
