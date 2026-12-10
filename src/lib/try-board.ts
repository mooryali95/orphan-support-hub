/**
 * «لوحة الانتظار» في التجربة وحدها: كلّ طفلٍ نموذجيّ ينتظر كافلاً مربّعٌ واحد، والمربّعات
 * مجمّعة بالدولة، ومساحة الدولة عدد أطفالها المنتظرين. حسابٌ خالص بلا متصفّح ولا خادم، فيُختبر
 * وحده (`try-board.test.ts`). لا اسم ولا صورة ولا مدينة: المعرّف والحالة ومدّة الانتظار فقط.
 */
import { continentOf } from "@/lib/countries";
import { gapOf, type TryChild } from "@/lib/try-demo";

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
  /** what remains of the child's monthly need, in the trial currency: the tile's area */
  value: number;
  mark?: BoardMark;
};

export type BoardCountry = {
  id: string;
  tiles: BoardTile[];
  value: number;
  waiting: number;
  partial: number;
};

export type BoardRegionId = "mena" | "africa" | "asia" | "europe" | "americas" | "oceania";

export type BoardRegion = {
  id: BoardRegionId;
  countries: BoardCountry[];
  value: number;
  children: number;
};

/** الشرق الأوسط وشمال أفريقيا: يُفصل عن قارّتيه كما تعرضه الندوة. */
const MENA = new Set("DZ BH EG IQ JO KW LB LY MA MR OM PS QA SA SD SY TN AE YE IR".split(" "));

/** إقليم اللوحة لرمز الدولة؛ ما لا قارّة له يُضمّ إلى آسيا فلا يضيع طفل. */
export function boardRegionOf(code: string): BoardRegionId {
  const co = code.toUpperCase();
  if (MENA.has(co)) return "mena";
  switch (continentOf(co)) {
    case "AF":
      return "africa";
    case "EU":
      return "europe";
    case "NA":
    case "SA":
      return "americas";
    case "OC":
      return "oceania";
    default:
      return "asia";
  }
}

type BoardChild = Pick<TryChild, "id" | "co" | "need" | "funded" | "waitingDays">;

/** من ينتظر: لم تكتمل حاجته الشهرية. */
export const isWaiting = (c: BoardChild) => gapOf(c) > 0;

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * يبني شجرة اللوحة: إقليم ← دولة ← طفل. مساحة المربّع ما بقي من حاجة الطفل (عملة التجربة
 * الواحدة، بلا تحويل)، ومساحة الدولة والإقليم مجموع مربّعاتها. منتظرون فقط، والمكرّر يُحذف.
 */
export function buildBoard(children: readonly BoardChild[]): BoardRegion[] {
  const seen = new Set<string>();
  const byCo = new Map<string, BoardChild[]>();
  for (const c of children) {
    if (seen.has(c.id) || !isWaiting(c)) continue;
    seen.add(c.id);
    byCo.set(c.co, [...(byCo.get(c.co) ?? []), c]);
  }
  const regions = new Map<BoardRegionId, BoardCountry[]>();
  for (const [co, list] of byCo) {
    const kids = [...list].sort((a, b) => b.waitingDays - a.waitingDays || byId(a, b));
    const longest = kids[0]?.id;
    const newest = kids.length > 1 ? kids.at(-1)?.id : undefined;
    const tiles: BoardTile[] = kids.map((c) => ({
      id: c.id,
      state: c.funded > 0 ? "partial" : "waiting",
      waitingDays: c.waitingDays,
      value: gapOf(c),
      ...(c.id === longest ? { mark: "longest" as const } : {}),
      ...(c.id === newest ? { mark: "newest" as const } : {}),
    }));
    const country: BoardCountry = {
      id: co,
      tiles,
      value: tiles.reduce((s, t) => s + t.value, 0),
      waiting: tiles.filter((t) => t.state === "waiting").length,
      partial: tiles.filter((t) => t.state === "partial").length,
    };
    const r = boardRegionOf(co);
    regions.set(r, [...(regions.get(r) ?? []), country]);
  }
  return [...regions]
    .map(([id, countries]) => ({
      id,
      countries: countries.sort((a, b) => b.value - a.value || byId(a, b)),
      value: countries.reduce((s, c) => s + c.value, 0),
      children: countries.reduce((s, c) => s + c.tiles.length, 0),
    }))
    .sort((a, b) => b.value - a.value || byId(a, b));
}

/** هل يتّسع المستطيل لاسمٍ كامل بخطّ text-caption (نحو 8px للحرف)؟ لا قصّ بنقاط أبداً. */
export const fitsLabel = (name: string, r: Pick<Rect, "w" | "h">, minH = 40) =>
  r.w >= name.length * 8 + 16 && r.h >= minH;
