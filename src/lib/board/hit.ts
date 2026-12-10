/**
 * اختبار الضغطة على «لوحة الانتظار»: شبكةٌ مكانية بخلايا 32 وحدةً عالمية تُبنى مع التخطيط،
 * فتُحلّ الضغطة في O(1) تقريباً (`docs/design/waiting-board.ar.md` 11).
 */
import type { Scene } from "@/lib/board/layout";

export const CELL = 32;

export type HitGrid = { cols: number; rows: number; cells: number[][]; scene: Scene };

export function buildGrid(scene: Scene): HitGrid {
  const cols = Math.max(1, Math.ceil(scene.w / CELL));
  const rows = Math.max(1, Math.ceil(scene.h / CELL));
  const cells: number[][] = Array.from({ length: cols * rows }, () => []);
  const clampC = (v: number) => Math.min(cols - 1, Math.max(0, Math.floor(v / CELL)));
  const clampR = (v: number) => Math.min(rows - 1, Math.max(0, Math.floor(v / CELL)));
  for (const i of scene.tiles) {
    const n = scene.nodes[i]!;
    for (let r = clampR(n.y); r <= clampR(n.y + n.h); r++)
      for (let c = clampC(n.x); c <= clampC(n.x + n.w); c++) cells[r * cols + c]!.push(i);
  }
  return { cols, rows, cells, scene };
}

const inside = (n: { x: number; y: number; w: number; h: number }, x: number, y: number) =>
  x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h;

/** the deepest node under a world point: a tile, else the country, region or door around it */
export function hitTest(grid: HitGrid, x: number, y: number): number {
  const { scene, cols, rows } = grid;
  if (x < 0 || y < 0 || x > scene.w || y > scene.h) return -1;
  const c = Math.min(cols - 1, Math.floor(x / CELL));
  const r = Math.min(rows - 1, Math.floor(y / CELL));
  for (const i of grid.cells[r * cols + c] ?? []) if (inside(scene.nodes[i]!, x, y)) return i;
  // between tiles: walk down from the door that holds the point
  let found = -1;
  let level = scene.doors;
  while (level.length > 0) {
    const next = level.find((i) => inside(scene.nodes[i]!, x, y));
    if (next === undefined) break;
    found = next;
    level = scene.nodes[next]!.children;
  }
  return found;
}
