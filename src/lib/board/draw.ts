/**
 * رسم «لوحة الانتظار» على `<canvas>` ثنائيّ الأبعاد (`docs/design/waiting-board.ar.md` 5 و6 و11).
 * نقيّ بلا DOM: يأخذ سياق الرسم والمشهد والكاميرا واللوحة اللونية، فيُختبر في Node (رسمٌ كامل
 * أقلّ من 6ms لـ 2,000 مربّع). الألوان القسرية: التعبئة `Canvas` والحدود `CanvasText` والمعنى
 * نقشٌ أو حرف. لا نصّ تحت 13px، ولا قصّ بنقاط: ما لا يتّسع يُحذف كاملاً.
 */
import type { GivingTrack } from "@/config/giving-tracks";
import { levelOf, toScreen, type Camera } from "@/lib/board/camera";
import type { Scene, SceneNode } from "@/lib/board/layout";
import {
  bandOf,
  css,
  GLYPHS,
  KIND_SHARE,
  LENS_STEPS,
  mix,
  NEUTRAL_SHARE,
  patternOf,
  ramp,
  type Lens,
  type RGB,
} from "@/lib/board/lenses";

/** the type floor on the board: captions 13px (`text-caption`), labels 14px (`text-small`) */
export const CAPTION_PX = 13;
export const LABEL_PX = 14;

export type Palette = {
  kinds: Record<GivingTrack, RGB>;
  card: RGB;
  fg: RGB;
  muted: RGB;
  gold: RGB;
  /** forced colours: system colours only, meaning carried by pattern and letter */
  forced: boolean;
  /** prefers-contrast: more — colours stay, patterns and firmer outlines join them */
  contrast: boolean;
  /** the reader chose «patterns with colours» */
  patterns: boolean;
};

export type DrawText = {
  /** a region or country title, or null when it should not be drawn */
  label: (node: SceneNode) => string | null;
  /** caption lines for a tile at level 2 (one line) or 3 (several) */
  caption: (node: SceneNode, level: 2 | 3) => string[];
  font: string;
  rtl: boolean;
  locale: "ar" | "en";
  /** tiles the personal sentence picks out: a 2px frame, nothing else dimmed */
  framed?: ReadonlySet<string>;
};

type Ctx = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "font"
  | "textAlign"
  | "textBaseline"
  | "fillRect"
  | "strokeRect"
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "arc"
  | "fill"
  | "stroke"
  | "save"
  | "restore"
  | "rect"
  | "clip"
  | "fillText"
  | "measureText"
  | "setLineDash"
  | "setTransform"
>;

const rampCache = new WeakMap<Palette, Map<string, string[]>>();

/** the fill of a tile under a lens, as a CSS colour */
export function fillOf(node: SceneNode, lens: Lens, pal: Palette): string {
  const tile = node.tile!;
  if (pal.forced) return css(pal.card);
  if (lens === "kind") return css(mix(pal.kinds[tile.kind], pal.card, KIND_SHARE[tile.state]));
  const band = bandOf(tile, lens);
  if (band === null) return css(mix(pal.fg, pal.card, NEUTRAL_SHARE));
  let cache = rampCache.get(pal);
  if (!cache) rampCache.set(pal, (cache = new Map()));
  // the level lens is categorical across doors: a neutral ramp, letters carry the category
  const base = lens === "level" ? pal.fg : pal.kinds[tile.kind];
  const key = `${lens}:${lens === "level" ? "fg" : tile.kind}`;
  let tones = cache.get(key);
  if (!tones) cache.set(key, (tones = ramp(base, pal.card, LENS_STEPS[lens]).map(css)));
  return tones[band] ?? tones[tones.length - 1]!;
}

function hatch(ctx: Ctx, x: number, y: number, w: number, h: number, gap: number, angle: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.beginPath();
  if (angle === 90) {
    for (let i = x + gap / 2; i < x + w; i += gap) {
      ctx.moveTo(i, y);
      ctx.lineTo(i, y + h);
    }
  } else {
    const dir = angle === 45 ? 1 : -1;
    for (let i = -h; i < w + h; i += gap) {
      const x0 = dir > 0 ? x + i : x + w - i;
      ctx.moveTo(x0, y + h);
      ctx.lineTo(x0 + dir * h, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function pill(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  maxW: number,
  px: number,
  pal: Palette,
  dt: DrawText,
  weight = 600,
) {
  ctx.font = `${weight} ${px}px ${dt.font}`;
  const tw = ctx.measureText(text).width;
  const pad = 4;
  if (tw + pad * 2 > maxW) return false;
  const lh = Math.round(px * 1.5);
  const bx = dt.rtl ? x - tw - pad * 2 : x;
  ctx.fillStyle = css(pal.card);
  ctx.fillRect(bx, y, tw + pad * 2, lh);
  if (pal.forced || pal.contrast) {
    ctx.strokeStyle = css(pal.fg);
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 0.5, y + 0.5, tw + pad * 2 - 1, lh - 1);
  }
  ctx.fillStyle = css(pal.fg);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + pad, y + lh / 2 + 0.5);
  return true;
}

export type DrawStats = { drawn: number; level: 0 | 1 | 2 | 3 };

/**
 * draws the whole scene for a camera into a `vw`×`vh` viewport. Returns how many tiles were
 * drawn and the level of the median visible tile (for the reader's announcement).
 */
export function drawScene(
  ctx: Ctx,
  scene: Scene,
  cam: Camera,
  vw: number,
  vh: number,
  lens: Lens,
  pal: Palette,
  dt: DrawText,
): DrawStats {
  ctx.fillStyle = css(pal.card);
  ctx.fillRect(0, 0, vw, vh);
  const outline = css(pal.fg);
  const pattern = pal.forced || pal.contrast || pal.patterns;
  const sides: number[] = [];
  let drawn = 0;
  for (const i of scene.tiles) {
    const node = scene.nodes[i]!;
    const r = toScreen(cam, node);
    if (r.x > vw || r.y > vh || r.x + r.w < 0 || r.y + r.h < 0) continue;
    const side = Math.min(r.w, r.h);
    sides.push(side);
    const gap = side >= 3 ? 1 : 0;
    const x = r.x;
    const y = r.y;
    const w = Math.max(0.5, r.w - gap);
    const h = Math.max(0.5, r.h - gap);
    const tile = node.tile!;
    ctx.fillStyle = fillOf(node, lens, pal);
    ctx.fillRect(x, y, w, h);
    drawn++;
    if (side >= 4 && dt.framed?.has(tile.id)) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.strokeRect(x + 1, y + 1, Math.max(0, w - 2), Math.max(0, h - 2));
    }
    if (side < 6) continue;
    if (pattern) {
      const p = patternOf(tile, lens);
      ctx.strokeStyle = outline;
      ctx.lineWidth = 1;
      if (p.spacing !== null) hatch(ctx, x, y, w, h, p.spacing, p.angle);
      // states as outlines: solid when nothing is funded yet, dashed when partly funded
      ctx.lineWidth = pal.contrast && !pal.forced ? 1.5 : 1;
      ctx.setLineDash(tile.state === "partial" ? [3, 2] : []);
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.setLineDash([]);
      if (p.glyph !== null && side >= 40)
        pill(
          ctx,
          GLYPHS[dt.locale][p.glyph] ?? "",
          dt.rtl ? x + 4 : x + w - 26,
          y + h - 26,
          24,
          CAPTION_PX,
          pal,
          dt,
          700,
        );
    }
    if (side >= 12) {
      ctx.strokeStyle = outline;
      ctx.fillStyle = outline;
      ctx.lineWidth = 1.25;
      // marks sit in the corner away from the text, which starts at the reading edge
      const farX = dt.rtl ? x + 5 : x + w - 5;
      const nearX = dt.rtl ? x + w - 5 : x + 5;
      if (tile.mark === "newest") {
        ctx.beginPath();
        ctx.arc(farX, y + 5, 3, 0, Math.PI * 2);
        ctx.stroke();
      } else if (tile.mark === "longest") {
        ctx.beginPath();
        ctx.moveTo(farX - 3, y + 9);
        ctx.lineTo(farX + 3, y + 3);
        ctx.stroke();
      }
      if (!pattern && tile.state === "partial") {
        ctx.beginPath();
        ctx.arc(nearX, y + h - 5, 1.75, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (side >= 40) {
      const level = levelOf(side) as 2 | 3;
      const lines = dt.caption(node, level);
      let ly = y + 16;
      for (const line of lines) {
        if (ly + 20 > y + h) break;
        pill(ctx, line, dt.rtl ? x + w - 6 : x + 6, ly, w - 12, CAPTION_PX, pal, dt);
        ly += 22;
      }
    }
  }
  // region and country titles, drawn last so they sit above the tiles
  for (const node of scene.nodes) {
    if (node.depth !== 1 && node.depth !== 2) continue;
    const text = dt.label(node);
    if (!text) continue;
    const r = toScreen(cam, node);
    if (r.x > vw || r.y > vh || r.x + r.w < 0 || r.y + r.h < 0) continue;
    if (r.h < 40) continue;
    const top = Math.max(r.y + 4, 4);
    if (top + 22 > r.y + r.h) continue;
    const startX = dt.rtl ? Math.min(r.x + r.w, vw) - 4 : Math.max(r.x, 0) + 4;
    const room = Math.min(r.x + r.w, vw) - Math.max(r.x, 0) - 8;
    pill(ctx, text, startX, top, room, LABEL_PX, pal, dt, node.depth === 1 ? 700 : 600);
  }
  // doors are never compared: a gold hairline in the middle of the gap between them
  if (scene.doors.length > 1) {
    ctx.strokeStyle = pal.forced ? outline : css(pal.gold);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of scene.doors.slice(1)) {
      const n = scene.nodes[d]!;
      const r = toScreen(cam, n);
      const g = scene.gap * cam.s;
      if (scene.vertical) {
        const yy = r.y - g / 2;
        ctx.moveTo(0, yy);
        ctx.lineTo(vw, yy);
      } else {
        const xx = r.x + r.w + g / 2;
        ctx.moveTo(xx, 0);
        ctx.lineTo(xx, vh);
      }
    }
    ctx.stroke();
  }
  sides.sort((a, b) => a - b);
  return { drawn, level: levelOf(sides[Math.floor(sides.length / 2)] ?? 0) };
}
