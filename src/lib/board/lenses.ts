/**
 * عدسات «الألوان حسب» (`docs/design/waiting-board.ar.md` 5): تعيد التلوين فقط على الهندسة
 * نفسها. التسلسليّ مبنيٌّ على درجة لون النوع نفسه ممزوجاً بالبطاقة، فيبقى النوع مقروءاً، وفي
 * الداكن يصير الأعمق أفتح من نفسه لأنّ لون النوع هناك فاتح. ومع اللون دائماً نقشٌ أو رمزٌ أو
 * نصّ: لا يُعتمد على اللون وحده. لا عدسة للجنس ولا لليتم ولا للصحّة.
 */
import { GIVING_TRACKS, type GivingTrack } from "@/config/giving-tracks";
import type { BoardTile } from "@/lib/board/model";
import { FUND_LEVELS } from "@/lib/fund-levels";

export const LENSES = ["kind", "wait", "gap", "age", "stage", "level"] as const;
export type Lens = (typeof LENSES)[number];

/** which doors a lens speaks for; elsewhere the tile stays neutral and says so */
export const LENS_APPLIES: Record<Lens, readonly GivingTrack[]> = {
  kind: GIVING_TRACKS,
  wait: ["monthly", "qualification"],
  gap: GIVING_TRACKS,
  age: ["monthly"],
  stage: ["monthly", "qualification"],
  level: GIVING_TRACKS,
};

/** ordered lenses read deeper = more; the others are categories */
export const LENS_ORDERED: Record<Lens, boolean> = {
  kind: false,
  wait: true,
  gap: true,
  age: true,
  stage: false,
  level: false,
};

export const LENS_STEPS: Record<Lens, number> = {
  kind: GIVING_TRACKS.length,
  wait: 5,
  gap: 4,
  age: 4,
  stage: 3,
  level: FUND_LEVELS.length,
};

/** under 30 days, 30–89, 90–179, 180–364, a year or more */
export function waitBand(days: number): number {
  if (days < 30) return 0;
  if (days < 90) return 1;
  if (days < 180) return 2;
  if (days < 365) return 3;
  return 4;
}

/** 1–25%, 26–50%, 51–75%, 76–100% of what is lacking, as a share, never an amount */
export function gapBand(share: number): number {
  const pct = Math.round(Math.min(1, Math.max(0, share)) * 100);
  if (pct <= 25) return 0;
  if (pct <= 50) return 1;
  if (pct <= 75) return 2;
  return 3;
}

/** broad bands 0–5, 6–9, 10–13, 14–17; never an exact age */
export function ageBand(age: number): number {
  if (age <= 5) return 0;
  if (age <= 9) return 1;
  if (age <= 13) return 2;
  return 3;
}

/** a child's school stage: primary (to 11), middle (12–14), secondary (15 up) */
export const childStage = (age: number) => (age <= 11 ? 0 : age <= 14 ? 1 : 2);

/** a group's stage: not started, between the two measures, before the last measure */
export const groupStage = (nextSession: number, sessions: number) =>
  nextSession <= 1 ? 0 : nextSession >= sessions ? 2 : 1;

/** the tile's band under a lens, or null where the lens does not apply */
export function bandOf(tile: Pick<BoardTile, "kind" | "facets">, lens: Lens): number | null {
  if (!LENS_APPLIES[lens].includes(tile.kind)) return null;
  const f = tile.facets;
  switch (lens) {
    case "kind":
      return GIVING_TRACKS.indexOf(tile.kind);
    case "wait":
      return f.wait ?? null;
    case "gap":
      return f.gap;
    case "age":
      return f.age ?? null;
    case "stage":
      return f.stage ?? null;
    case "level":
      return FUND_LEVELS.indexOf(f.level);
  }
}

export type RGB = [number, number, number];

/** parses `#rrggbb`, `rgb(r, g, b)`, `rgb(r g b / a)` or `rgba(…)`; alpha is laid over `under` */
export function parseColor(src: string, under: RGB = [255, 255, 255]): RGB {
  const s = src.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = /rgba?\(([^)]+)\)/i.exec(s);
  if (!m) return under;
  const parts = m[1]!.split(/[\s,/]+/).filter(Boolean);
  const [r, g, b] = parts.slice(0, 3).map(Number) as RGB;
  const a =
    parts[3] === undefined
      ? 1
      : Number(parts[3].replace("%", "")) / (parts[3].endsWith("%") ? 100 : 1);
  return [r, g, b].map((v, i) => Math.round(v * a + under[i]! * (1 - a))) as RGB;
}

export const mix = (top: RGB, under: RGB, p: number): RGB =>
  top.map((v, i) => Math.round(v * p + under[i]! * (1 - p))) as RGB;

export const css = ([r, g, b]: RGB) => `rgb(${r} ${g} ${b})`;

const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
export const luminance = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
/** CIE L* (0–100) */
export function lightness(c: RGB): number {
  const y = luminance(c);
  return y <= 216 / 24389 ? (y * 24389) / 27 : 116 * Math.cbrt(y) - 16;
}

/** the mix range of a sequential ramp: from a pale tint to near the kind's own colour */
export const RAMP_FROM = 0.14;
export const RAMP_TO = 0.9;

/** `steps` tones of `base` over `card`, lightest share first */
export function ramp(base: RGB, card: RGB, steps: number): RGB[] {
  if (steps <= 1) return [mix(base, card, RAMP_TO)];
  return Array.from({ length: steps }, (_, i) =>
    mix(base, card, RAMP_FROM + ((RAMP_TO - RAMP_FROM) * i) / (steps - 1)),
  );
}

/** the kind lens: the door's colour, fainter when partly funded (with its dot as well) */
export const KIND_SHARE = { waiting: 1, partial: 0.45 } as const;
/** a tile a lens does not speak for */
export const NEUTRAL_SHARE = 0.1;

/**
 * the pattern drawn with or instead of colour (forced colours, high contrast, or the reader's
 * «patterns with colours»): ordered lenses hatch denser for deeper bands (8, 6, 4, 2px), the
 * lightest of five bands bare; categories carry a letter at level 2 and up and their own angle.
 */
export type Pattern = { spacing: number | null; angle: 45 | 135 | 90; glyph: number | null };

const SPACINGS = [8, 6, 4, 2];

export function patternOf(tile: Pick<BoardTile, "kind" | "facets">, lens: Lens): Pattern {
  const band = bandOf(tile, lens);
  const angle = (([45, 135, 90] as const)[GIVING_TRACKS.indexOf(tile.kind)] ??
    45) as Pattern["angle"];
  if (band === null) return { spacing: null, angle, glyph: null };
  if (LENS_ORDERED[lens]) {
    const steps = LENS_STEPS[lens];
    const k = band - (steps - SPACINGS.length);
    return { spacing: k < 0 ? null : SPACINGS[k]!, angle, glyph: null };
  }
  return { spacing: 6, angle, glyph: band };
}

/** the letters of the categories, Arabic then Latin */
export const GLYPHS = {
  ar: ["أ", "ب", "ج", "د", "هـ", "و", "ز"],
  en: ["A", "B", "C", "D", "E", "F", "G"],
} as const;
