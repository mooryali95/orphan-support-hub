/**
 * شكل «لوحة الانتظار» المشترك بين التجربة والحقيقيّ (`docs/design/waiting-board.ar.md` 11):
 * ثلاثة أبوابٍ لكلّ بابٍ وحدته، ولا رقم يجمع بينها. لا يستورد شيئاً من التجربة؛ بياناتها تصله
 * باسم `board.model` في منفذ البيانات. الفئات تُحسب مسبقاً فتبقى العدسة بحثاً في جدول ألوان.
 */
import type { GivingTrack } from "@/config/giving-tracks";
import { continentOf } from "@/lib/countries";
import type { FundLevel } from "@/lib/fund-levels";

export type Rect = { x: number; y: number; w: number; h: number };
export type Weighted = { id: string; value: number };
export type Placed<T extends Weighted> = T & Rect;

export type BoardState = "waiting" | "partial";
export type BoardMark = "newest" | "longest";
export type BoardUnit = "child" | "seat" | "item";
export type NeedItem = "bags" | "clothes" | "devices";

/** band indexes for the lenses (`lenses.ts`); absent where a lens does not apply */
export type BoardFacets = {
  wait?: number;
  gap: number;
  age?: number;
  stage?: number;
  level: FundLevel;
};

export type BoardTile = {
  id: string;
  kind: GivingTrack;
  co: string;
  /** the region (`TryRegion.id` in the trial) for groups and needs */
  region?: string;
  state: BoardState;
  /** the full count this tile stands for, in its door's unit */
  count: number;
  /** the tile's area: 1 per child, the seats, or the items up to the cap */
  value: number;
  waitingDays?: number;
  mark?: BoardMark;
  of?: number;
  nextSession?: number;
  item?: NeedItem;
  /**
   * the monthly amount that covers this tile, in its own currency: the personal sentence frames
   * the tiles it fits (same currency only, never converted); never drawn as area
   */
  cover?: { amount: number; currency: string };
  /** a broad age band and a school stage only, never an exact age */
  facets: BoardFacets;
};

export type BoardCountry = {
  id: string;
  tiles: BoardTile[];
  value: number;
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
  tiles: number;
  regions: BoardRegion[];
};

/** three doors side by side; deliberately no figure across them */
export type BoardModel = { kinds: Record<GivingTrack, BoardDoor> };

/** what a data source hands the board: the model and display names of its places */
export type BoardData = {
  model: BoardModel;
  /** region and group display names by id, in the requested language */
  names: Record<string, string>;
  groupSessions?: number;
};

const MENA = new Set("DZ BH EG IQ JO KW LB LY MA MR OM PS QA SA SD SY TN AE YE IR".split(" "));

/** إقليم اللوحة لرمز الدولة؛ ما لا قارّة له يُضمّ إلى آسيا فلا يضيع مربّع. */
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

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** groups tiles by region then country; sizes are sums of the tiles' areas within one door */
export function arrange(tiles: readonly BoardTile[]): BoardRegion[] {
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

export const door = (kind: GivingTrack, unit: BoardUnit, regions: BoardRegion[]): BoardDoor => ({
  kind,
  unit,
  total: regions.reduce((s, r) => s + r.count, 0),
  tiles: regions.reduce((s, r) => s + r.countries.reduce((a, c) => a + c.tiles.length, 0), 0),
  regions,
});

export const UNIT_OF: Record<GivingTrack, BoardUnit> = {
  monthly: "child",
  qualification: "seat",
  in_kind: "item",
};

/** the tiles a monthly amount in `currency` covers: same currency only, no conversion */
export function coveredBy(
  doors: readonly BoardDoor[],
  amount: number | null,
  currency: string | null,
): { ids: Set<string>; currencies: Set<string> } {
  const ids = new Set<string>();
  const currencies = new Set<string>();
  for (const d of doors)
    for (const r of d.regions)
      for (const c of r.countries)
        for (const t of c.tiles) {
          if (!t.cover) continue;
          currencies.add(t.cover.currency);
          if (
            amount !== null &&
            amount > 0 &&
            currency === t.cover.currency &&
            t.cover.amount <= amount
          )
            ids.add(t.id);
        }
  return { ids, currencies };
}
