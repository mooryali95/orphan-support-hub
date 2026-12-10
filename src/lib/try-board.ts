/**
 * «لوحة الانتظار» في التجربة وحدها، المرحلة أ: ثلاثة أبوابٍ لا تتشارك وحدة ولا مساحة
 * (`docs/design/waiting-board.ar.md` 3.1 و3.2). كفالة: كلّ طفلٍ مربّعٌ مساحته 1. تأهيل: كلّ
 * مجموعةٍ مربّعٌ مساحته مقاعدها غير الممولة. عيني: كلّ حاجةٍ مربّعٌ مساحته وحداتها الناقصة حتى
 * سقفٍ ثابت. المساحة عددٌ لا مال، والنموذج لا يحمل رقماً يجمع بين الأبواب. حسابٌ خالص يُختبر
 * وحده (`try-board.test.ts`). لا اسم ولا صورة ولا مدينة.
 */
import { continentOf } from "@/lib/countries";
import type { GivingTrack } from "@/config/giving-tracks";
import type { BoardGroup } from "@/lib/try-board-groups";
import type { BoardNeed, NeedItem } from "@/lib/try-board-needs";
import { gapOf, type TryChild } from "@/lib/try-demo";

/** the owner's cap: a need draws at most 40 units; its full figure stays in the text */
export const NEED_AREA_CAP = 40;

/** a small fixed hash (FNV-1a), so the sample board draws the same on every load */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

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
export type BoardUnit = "child" | "seat" | "item";

export type BoardTile = {
  id: string;
  kind: GivingTrack;
  co: string;
  /** the trial region (`TryRegion.id`) for groups and needs */
  region?: string;
  /** waiting: nothing funded yet; partial: some of it is */
  state: BoardState;
  /** the full count this tile stands for, in its door's unit (1 child, seats, items) */
  count: number;
  /** the tile's area: 1 per child, the seats, or the items up to `NEED_AREA_CAP` */
  value: number;
  waitingDays?: number;
  mark?: BoardMark;
  /** groups: seats of a full group and the next session; needs: the item and what was asked */
  of?: number;
  nextSession?: number;
  item?: NeedItem;
};

export type BoardCountry = {
  id: string;
  tiles: BoardTile[];
  value: number;
  /** the door's unit counted in this country */
  count: number;
  partial: number;
};

export type BoardRegionId = "mena" | "africa" | "asia" | "europe" | "americas" | "oceania";

export type BoardRegion = {
  id: BoardRegionId;
  countries: BoardCountry[];
  value: number;
  count: number;
};

export type BoardDoor = {
  kind: GivingTrack;
  unit: BoardUnit;
  /** the door's own total in its own unit; never added to another door's */
  total: number;
  /** tiles on the door: children, groups or needs */
  tiles: number;
  regions: BoardRegion[];
};

/** three doors side by side; deliberately no figure across them */
export type BoardModel = { kinds: Record<GivingTrack, BoardDoor> };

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

/** groups tiles by region then country; sizes are the sum of the tiles' areas within one door */
function arrange(tiles: readonly BoardTile[]): BoardRegion[] {
  const byCo = new Map<string, BoardTile[]>();
  for (const t of tiles) byCo.set(t.co, [...(byCo.get(t.co) ?? []), t]);
  const regions = new Map<BoardRegionId, BoardCountry[]>();
  for (const [co, list] of byCo) {
    const country: BoardCountry = {
      id: co,
      tiles: list,
      value: list.reduce((s, t) => s + t.value, 0),
      count: list.reduce((s, t) => s + t.count, 0),
      partial: list.filter((t) => t.state === "partial").length,
    };
    const r = boardRegionOf(co);
    regions.set(r, [...(regions.get(r) ?? []), country]);
  }
  return [...regions]
    .map(([id, countries]) => ({
      id,
      countries: countries.sort((a, b) => b.value - a.value || byId(a, b)),
      value: countries.reduce((s, c) => s + c.value, 0),
      count: countries.reduce((s, c) => s + c.count, 0),
    }))
    .sort((a, b) => b.value - a.value || byId(a, b));
}

/**
 * باب الكفالة: إقليم ← دولة ← طفل. كلّ طفلٍ منتظرٍ مربّعٌ مساحته 1، مهما بقي من حاجته؛
 * المبلغ ليس مساحة. منتظرون فقط، والمكرّر يُحذف. الأطول انتظاراً والأحدث في كلّ دولة معلَّمان.
 */
export function buildBoard(children: readonly BoardChild[]): BoardRegion[] {
  const seen = new Set<string>();
  const byCo = new Map<string, BoardChild[]>();
  for (const c of children) {
    if (seen.has(c.id) || !isWaiting(c)) continue;
    seen.add(c.id);
    byCo.set(c.co, [...(byCo.get(c.co) ?? []), c]);
  }
  const tiles: BoardTile[] = [];
  for (const list of byCo.values()) {
    const kids = [...list].sort((a, b) => b.waitingDays - a.waitingDays || byId(a, b));
    const longest = kids[0]?.id;
    const newest = kids.length > 1 ? kids.at(-1)?.id : undefined;
    for (const c of kids)
      tiles.push({
        id: c.id,
        kind: "monthly",
        co: c.co,
        state: c.funded > 0 ? "partial" : "waiting",
        count: 1,
        value: 1,
        waitingDays: c.waitingDays,
        ...(c.id === longest ? { mark: "longest" as const } : {}),
        ...(c.id === newest ? { mark: "newest" as const } : {}),
      });
  }
  return arrange(tiles);
}

/** باب التأهيل: كلّ مجموعةٍ فيها مقعدٌ غير ممول مربّعٌ مساحته مقاعدها الفارغة. */
export function buildGroupDoor(groups: readonly BoardGroup[], size: number): BoardRegion[] {
  return arrange(
    groups
      .filter((g) => g.seats > 0)
      .map((g) => ({
        id: g.id,
        kind: "qualification" as const,
        co: g.co,
        region: g.region,
        state: g.seats < size ? ("partial" as const) : ("waiting" as const),
        count: g.seats,
        value: g.seats,
        of: size,
        nextSession: g.nextSession,
        waitingDays: g.waitingDays,
      })),
  );
}

/** باب العيني: كلّ حاجةٍ مربّعٌ مساحته الوحدات الناقصة حتى `NEED_AREA_CAP`، والرقم الكامل في `count`. */
export function buildNeedDoor(needs: readonly BoardNeed[]): BoardRegion[] {
  return arrange(
    needs
      .filter((n) => n.missing > 0)
      .map((n) => ({
        id: n.id,
        kind: "in_kind" as const,
        co: n.co,
        region: n.region,
        state: n.missing < n.of ? ("partial" as const) : ("waiting" as const),
        count: n.missing,
        value: Math.min(n.missing, NEED_AREA_CAP),
        of: n.of,
        item: n.item,
      })),
  );
}

const door = (kind: GivingTrack, unit: BoardUnit, regions: BoardRegion[]): BoardDoor => ({
  kind,
  unit,
  total: regions.reduce((s, r) => s + r.count, 0),
  tiles: regions.reduce((s, r) => s + r.countries.reduce((a, c) => a + c.tiles.length, 0), 0),
  regions,
});

/** النموذج الكامل: ثلاثة أبوابٍ بوحداتها، ولا مجموع بينها. */
export function buildBoardModel(input: {
  children: readonly BoardChild[];
  groups: readonly BoardGroup[];
  groupSize: number;
  needs: readonly BoardNeed[];
}): BoardModel {
  return {
    kinds: {
      qualification: door("qualification", "seat", buildGroupDoor(input.groups, input.groupSize)),
      monthly: door("monthly", "child", buildBoard(input.children)),
      in_kind: door("in_kind", "item", buildNeedDoor(input.needs)),
    },
  };
}

/** هل يتّسع المستطيل لاسمٍ كامل بخطّ text-caption (نحو 8px للحرف)؟ لا قصّ بنقاط أبداً. */
export const fitsLabel = (name: string, r: Pick<Rect, "w" | "h">, minH = 40) =>
  r.w >= name.length * 8 + 16 && r.h >= minH;
