/**
 * تخطيط «لوحة الانتظار» (`docs/design/waiting-board.ar.md` 11): تقسيمٌ مربّعيّ حتميّ يُحسب مرّة
 * في إحداثيّاتٍ عالمية ثابتة، والكاميرا تحويلٌ فقط. الأبواب متجاورةٌ بفاصلٍ صريح، ولا تُقارَن
 * مساحاتها: كلّ بابٍ يملأ مستطيله كاملاً مهما كان عدده.
 */
import type { BoardDoor, BoardTile, Placed, Rect, Weighted } from "@/lib/board/model";

const byWeight = <T extends Weighted>(a: T, b: T) =>
  b.value - a.value || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function worst(row: number[], side: number): number {
  const s = row.reduce((a, b) => a + b, 0);
  if (s <= 0 || side <= 0) return Infinity;
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

/**
 * تقسيمٌ مربّعيّ (squarified, Bruls وآخرون) للمستطيل `box` بحسب `value`. حتميّ، ومن اليمين
 * إلى اليسار: الأكبر في الزاوية اليمنى العليا. القيم غير الموجبة تُسقَط.
 */
export function squarify<T extends Weighted>(items: readonly T[], box: Rect): Placed<T>[] {
  const list = items.filter((i) => Number.isFinite(i.value) && i.value > 0).sort(byWeight);
  if (list.length === 0 || box.w <= 0 || box.h <= 0) return [];
  const total = list.reduce((a, i) => a + i.value, 0);
  const scale = (box.w * box.h) / total;
  const queue = list.map((item) => ({ item, area: item.value * scale }));
  const out: Placed<T>[] = [];
  let x = 0;
  let y = 0;
  let w = box.w;
  let h = box.h;
  while (queue.length > 0) {
    const side = Math.min(w, h);
    const row = [queue.shift()!];
    const areasOf = (r: typeof row) => r.map((e) => e.area);
    while (
      queue.length > 0 &&
      worst(areasOf([...row, queue[0]!]), side) <= worst(areasOf(row), side)
    )
      row.push(queue.shift()!);
    const sum = row.reduce((a, e) => a + e.area, 0);
    const last = queue.length === 0;
    if (w >= h) {
      const cw = last ? w : sum / h;
      let cy = y;
      row.forEach((e, k) => {
        const ch = k === row.length - 1 ? y + h - cy : e.area / cw;
        out.push({ ...e.item, x, y: cy, w: cw, h: ch });
        cy += ch;
      });
      x += cw;
      w -= cw;
    } else {
      const rh = last ? h : sum / w;
      let cx = x;
      row.forEach((e, k) => {
        const rw = k === row.length - 1 ? x + w - cx : e.area / rh;
        out.push({ ...e.item, x: cx, y, w: rw, h: rh });
        cx += rw;
      });
      y += rh;
      h -= rh;
    }
  }
  return out.map((r) => ({ ...r, x: box.x + (box.w - r.x - r.w), y: box.y + r.y }));
}

/** هل يتّسع المستطيل لاسمٍ كامل بخطّ text-caption (نحو 8px للحرف)؟ لا قصّ بنقاط أبداً. */
export const fitsLabel = (name: string, r: Pick<Rect, "w" | "h">, minH = 40) =>
  r.w >= name.length * 8 + 16 && r.h >= minH;

/** depth 0 a door, 1 a region, 2 a country, 3 a tile */
export type SceneNode = Rect & {
  key: string;
  depth: 0 | 1 | 2 | 3;
  door: number;
  parent: number;
  children: number[];
  /** region id, country code or tile id */
  id: string;
  kind: BoardDoor["kind"];
  count: number;
  partial: number;
  tile?: BoardTile;
};

export type Scene = {
  nodes: SceneNode[];
  /** world size: the canvas's CSS size at zoom 1 */
  w: number;
  h: number;
  /** indexes of the door nodes, in drawing order */
  doors: number[];
  /** indexes of tile nodes, for drawing in one pass */
  tiles: number[];
  /** the gap between doors (world units); a gold hairline is drawn in its middle */
  gap: number;
  vertical: boolean;
};

const inset = (r: Rect, pad: number): Rect => ({
  x: r.x + pad,
  y: r.y + pad,
  w: Math.max(0, r.w - pad * 2),
  h: Math.max(0, r.h - pad * 2),
});

/**
 * lays the doors out side by side (`vertical` stacks them, phones) in a `w`×`h` world with a
 * `gap` between them. Each door fills its own rectangle whatever its count.
 */
export function layoutScene(
  doors: readonly BoardDoor[],
  w: number,
  h: number,
  opts: { gap?: number; vertical?: boolean } = {},
): Scene {
  const gap = opts.gap ?? 16;
  const vertical = opts.vertical ?? false;
  const nodes: SceneNode[] = [];
  const scene: Scene = { nodes, w, h, doors: [], tiles: [], gap, vertical };
  const n = doors.length;
  if (n === 0 || w <= 0 || h <= 0) return scene;
  const span = ((vertical ? h : w) - gap * (n - 1)) / n;
  const add = (node: SceneNode) => {
    nodes.push(node);
    if (node.parent >= 0) nodes[node.parent]!.children.push(nodes.length - 1);
    return nodes.length - 1;
  };
  doors.forEach((d, di) => {
    // RTL: the first door stands at the right on a wide screen
    const box: Rect = vertical
      ? { x: 0, y: di * (span + gap), w, h: span }
      : { x: w - (di + 1) * span - di * gap, y: 0, w: span, h };
    const doorIdx = add({
      ...box,
      key: d.kind,
      depth: 0,
      door: di,
      parent: -1,
      children: [],
      id: d.kind,
      kind: d.kind,
      count: d.total,
      partial: 0,
    });
    scene.doors.push(doorIdx);
    for (const r of squarify(d.regions, box)) {
      const ri = add({
        ...inset(r, 1.5),
        key: `${d.kind}/${r.id}`,
        depth: 1,
        door: di,
        parent: doorIdx,
        children: [],
        id: r.id,
        kind: d.kind,
        count: r.count,
        partial: r.countries.reduce((s, c) => s + c.partial, 0),
      });
      for (const c of squarify(r.countries, inset(nodes[ri]!, 1))) {
        const ci = add({
          ...inset(c, 0.75),
          key: `${d.kind}/${r.id}/${c.id}`,
          depth: 2,
          door: di,
          parent: ri,
          children: [],
          id: c.id,
          kind: d.kind,
          count: c.count,
          partial: c.partial,
        });
        for (const t of squarify(c.tiles, nodes[ci]!)) {
          const { x, y, w: tw, h: th } = t;
          scene.tiles.push(
            add({
              x,
              y,
              w: tw,
              h: th,
              key: `${d.kind}/${r.id}/${c.id}/${t.id}`,
              depth: 3,
              door: di,
              parent: ci,
              children: [],
              id: t.id,
              kind: d.kind,
              count: t.count,
              partial: t.state === "partial" ? 1 : 0,
              tile: t,
            }),
          );
        }
      }
    }
  });
  return scene;
}
