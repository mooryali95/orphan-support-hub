/**
 * كاميرا «لوحة الانتظار» (`docs/design/waiting-board.ar.md` 6): تحريكٌ وتكبيرٌ مستمرّان بين ×1
 * و×24، والدرجة الدلالية تُقرأ من الحجم الفعليّ للمربّع على الشاشة لا من نقرة. نقيّة، تُختبر وحدها.
 */
import type { Rect } from "@/lib/board/model";

export type Camera = { s: number; tx: number; ty: number };
export type Viewport = { w: number; h: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 24;
/** one camera move, as the spec's country landing */
export const MOVE_MS = 480;

export const HOME: Camera = { s: 1, tx: 0, ty: 0 };

/** keeps the world covering the viewport: no blank margin beyond the board's own edge */
export function clampCamera(c: Camera, v: Viewport): Camera {
  const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.s));
  const minX = v.w - v.w * s;
  const minY = v.h - v.h * s;
  return {
    s,
    tx: Math.min(0, Math.max(minX, c.tx)),
    ty: Math.min(0, Math.max(minY, c.ty)),
  };
}

/** zooms by `factor` keeping the screen point (px, py) still */
export function zoomAt(c: Camera, factor: number, px: number, py: number, v: Viewport): Camera {
  const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.s * factor));
  const k = s / c.s;
  return clampCamera({ s, tx: px - (px - c.tx) * k, ty: py - (py - c.ty) * k }, v);
}

export const panBy = (c: Camera, dx: number, dy: number, v: Viewport): Camera =>
  clampCamera({ s: c.s, tx: c.tx + dx, ty: c.ty + dy }, v);

/** the camera that shows `r` whole, centred, with a margin in screen pixels */
export function fitRect(r: Rect, v: Viewport, margin = 12): Camera {
  if (r.w <= 0 || r.h <= 0) return HOME;
  const s = Math.min((v.w - margin * 2) / r.w, (v.h - margin * 2) / r.h);
  const sc = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s));
  return clampCamera(
    { s: sc, tx: v.w / 2 - (r.x + r.w / 2) * sc, ty: v.h / 2 - (r.y + r.h / 2) * sc },
    v,
  );
}

export const toScreen = (c: Camera, r: Rect): Rect => ({
  x: r.x * c.s + c.tx,
  y: r.y * c.s + c.ty,
  w: r.w * c.s,
  h: r.h * c.s,
});

export const toWorld = (c: Camera, px: number, py: number) => ({
  x: (px - c.tx) / c.s,
  y: (py - c.ty) / c.s,
});

/** semantic level of a tile from its shorter on-screen side: 0 world … 3 tile */
export function levelOf(side: number): 0 | 1 | 2 | 3 {
  if (side < 6) return 0;
  if (side < 40) return 1;
  if (side < 120) return 2;
  return 3;
}

const ease = (t: number) => 1 - (1 - t) ** 3;

/** the camera `t` of the way (0…1) from `a` to `b`, interpolating zoom geometrically */
export function between(a: Camera, b: Camera, t: number): Camera {
  const k = ease(Math.min(1, Math.max(0, t)));
  const s = a.s * (b.s / a.s) ** k;
  // keep the world point at the screen centre moving along a straight line
  const lerp = (p: number, q: number) => p + (q - p) * k;
  const ax = -a.tx / a.s;
  const bx = -b.tx / b.s;
  const ay = -a.ty / a.s;
  const by = -b.ty / b.s;
  return { s, tx: -lerp(ax, bx) * s, ty: -lerp(ay, by) * s };
}

/** reduced motion: no sliding camera; the move is a jump */
export const moveMs = (reduced: boolean) => (reduced ? 0 : MOVE_MS);

export const sameCamera = (a: Camera, b: Camera) =>
  Math.abs(a.s - b.s) < 1e-6 && Math.abs(a.tx - b.tx) < 0.01 && Math.abs(a.ty - b.ty) < 0.01;
