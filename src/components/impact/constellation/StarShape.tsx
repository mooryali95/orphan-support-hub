import type { ImpactKind } from "@/lib/impact-record";

/**
 * the kind's colour, shared with the waiting board and «أثري»'s kind cards (`--kind-*` in
 * styles.css, `waiting-board.ar.md` 4.3), through currentColor; the shape and label carry meaning
 */
export const KIND_TONE: Record<ImpactKind, string> = {
  sponsorship: "text-kind-monthly",
  qualification: "text-kind-qualification",
  in_kind: "text-kind-in-kind",
};

/**
 * one star's outline at (x, y): a circle for a sponsorship, a diamond for qualification and a
 * tilted square for in-kind support. Thin strokes; `glow` sets how clearly it is drawn.
 */
export function StarShape({
  kind,
  x,
  y,
  r = 10,
  glow = 1,
}: {
  kind: ImpactKind;
  x: number;
  y: number;
  r?: number;
  glow?: number;
}) {
  const common = {
    fill: "currentColor",
    fillOpacity: 0.15 + 0.35 * glow,
    stroke: "currentColor",
    strokeOpacity: glow,
    strokeWidth: 1.5,
  };
  if (kind === "sponsorship") return <circle cx={x} cy={y} r={r} {...common} />;
  const s = kind === "qualification" ? r * 1.5 : r * 1.6;
  const angle = kind === "qualification" ? 45 : 15;
  return (
    <rect
      x={x - s / 2}
      y={y - s / 2}
      width={s}
      height={s}
      transform={`rotate(${angle} ${x} ${y})`}
      {...common}
    />
  );
}

/** a small standalone glyph for lists and cards */
export function StarGlyph({ kind, glow = 1 }: { kind: ImpactKind; glow?: number }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${KIND_TONE[kind]}`}
      data-shape={kind}
    >
      <StarShape kind={kind} x={12} y={12} r={8} glow={glow} />
    </svg>
  );
}
