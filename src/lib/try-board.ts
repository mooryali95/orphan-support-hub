/**
 * «لوحة الانتظار» في التجربة وحدها: كلّ طفلٍ نموذجيّ ينتظر كافلاً مربّعٌ واحد، والمربّعات
 * مجمّعة بالدولة، ومساحة الدولة عدد أطفالها المنتظرين. حسابٌ خالص بلا متصفّح ولا خادم، فيُختبر
 * وحده (`try-board.test.ts`). لا اسم ولا صورة ولا مدينة: المعرّف والحالة ومدّة الانتظار فقط.
 */
import type { TryChild } from "@/lib/try-demo";

export type Rect = { x: number; y: number; w: number; h: number };
export type Weighted = { id: string; value: number };
export type Placed<T extends Weighted> = T & Rect;

/** ترتيبٌ ثابت: الأكبر أوّلاً، والتعادل بالمعرّف فلا يتبدّل الرسم بين تحميلين. */
const byWeight = <T extends Weighted>(a: T, b: T) =>
  b.value - a.value || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** أسوأ نسبة أبعاد في صفٍّ طوله `side`. */
function worst(row: number[], side: number): number {
  const s = row.reduce((a, b) => a + b, 0);
  if (s <= 0 || side <= 0) return Infinity;
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min));
}

/**
 * تقسيمٌ مربّعيّ (squarified, Bruls وآخرون) للمستطيل `box` بحسب `value`. حتميّ، ومن اليمين
 * إلى اليسار: الأكبر في الزاوية اليمنى العليا. القيم غير الموجبة تُسقَط، والمدخل الفارغ يُرجع [].
 */
export function squarify<T extends Weighted>(items: readonly T[], box: Rect): Placed<T>[] {
  const list = items.filter((i) => Number.isFinite(i.value) && i.value > 0).sort(byWeight);
  if (list.length === 0 || box.w <= 0 || box.h <= 0) return [];
  const total = list.reduce((a, i) => a + i.value, 0);
  const scale = (box.w * box.h) / total;
  const queue = list.map((item) => ({ item, area: item.value * scale }));
  const out: Placed<T>[] = [];
  // يُحسب يساراً إلى يمين في مستطيلٍ داخليّ ثم يُعكس أفقياً.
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
      // عمودٌ على الحافّة: عرضه sum/h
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

export type BoardState = "waiting" | "partial";
export type BoardMark = "newest" | "longest";

export type BoardTile = {
  id: string;
  state: BoardState;
  waitingDays: number;
  mark?: BoardMark;
};

export type BoardGroup = {
  /** country code, or `other` for the merged small countries */
  id: string;
  codes: string[];
  tiles: BoardTile[];
  waiting: number;
  partial: number;
};

/** أقلّ من هذا العدد من الأطفال المنتظرين تُضمّ الدولة إلى «أخرى». */
export const BOARD_MIN_GROUP = 5;
export const OTHER = "other";

type BoardChild = Pick<TryChild, "id" | "co" | "need" | "funded" | "waitingDays">;

/** من ينتظر: لم تكتمل حاجته الشهرية. */
export const isWaiting = (c: BoardChild) => c.funded < c.need;

/** يبني مجموعات اللوحة: منتظرون فقط، مكرّرٌ بالمعرّف يُحذف، وصغار الدول في «أخرى». */
export function buildBoard(children: readonly BoardChild[]): BoardGroup[] {
  const seen = new Set<string>();
  const byCo = new Map<string, BoardChild[]>();
  for (const c of children) {
    if (seen.has(c.id) || !isWaiting(c)) continue;
    seen.add(c.id);
    const list = byCo.get(c.co) ?? [];
    list.push(c);
    byCo.set(c.co, list);
  }
  const groups: { id: string; codes: string[]; kids: BoardChild[] }[] = [];
  const other: { id: string; codes: string[]; kids: BoardChild[] } = {
    id: OTHER,
    codes: [],
    kids: [],
  };
  for (const [co, kids] of [...byCo].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (kids.length < BOARD_MIN_GROUP) {
      other.codes.push(co);
      other.kids.push(...kids);
    } else groups.push({ id: co, codes: [co], kids });
  }
  // الأكثر انتظاراً أوّلاً، و«أخرى» آخراً
  groups.sort((a, b) => b.kids.length - a.kids.length || (a.id < b.id ? -1 : 1));
  if (other.kids.length) groups.push(other);
  return groups.map((g) => {
    const kids = [...g.kids].sort(
      (a, b) => b.waitingDays - a.waitingDays || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    const longest = kids[0]?.id;
    const newest = kids.length > 1 ? kids.at(-1)?.id : undefined;
    const tiles: BoardTile[] = kids.map((c) => ({
      id: c.id,
      state: c.funded > 0 ? "partial" : "waiting",
      waitingDays: c.waitingDays,
      ...(c.id === longest ? { mark: "longest" as const } : {}),
      ...(c.id === newest ? { mark: "newest" as const } : {}),
    }));
    return {
      id: g.id,
      codes: g.codes,
      tiles,
      waiting: tiles.filter((t) => t.state === "waiting").length,
      partial: tiles.filter((t) => t.state === "partial").length,
    };
  });
}
