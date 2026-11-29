import { cn } from "@/lib/utils";

/**
 * The twin-stroke motif: the two slanted strokes of the VerifiedSeal (the slants of WAMY's W,
 * echoed in Kahatayn's «//»), drawn in the product palette through currentColor. It is not the
 * WAMY logo redrawn, and WAMY navy/sky never appear here.
 *
 * Restraint (AGENTS.md, Ownership): one motif per viewport, never behind body text, forms, child
 * cards or photos, the catalog, admin or hall data panels. It is a mark, not an arrow, so it is
 * never mirrored; only its placement follows the reading direction (inset-inline-end). The
 * `stroke-motif` class hides it under forced-colors and prefers-contrast: more.
 */
const STROKES = [
  "M8.6 22.6 13.4 9.4h3.2l-4.8 13.2Z",
  "M15.4 22.6 20.2 9.4h3.2l-4.8 13.2Z",
] as const;

/** One large, quiet mark cropped by its surface's edge. */
export function StrokeMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="8 8 16 16"
      aria-hidden="true"
      focusable="false"
      className={cn("stroke-motif pointer-events-none absolute", className)}
    >
      <path d={STROKES[0]} fill="none" stroke="currentColor" strokeWidth={0.18} />
      <path d={STROKES[1]} fill="currentColor" />
    </svg>
  );
}

/** A centred divider ornament: hairline, twin strokes, hairline. */
export function StrokeRule({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "stroke-motif flex items-center justify-center gap-2 text-gold-line",
        className,
      )}
    >
      <span className="h-px w-12 bg-current" />
      <svg viewBox="8 8 16 16" className="size-4" focusable="false">
        <path d={STROKES[0]} fill="currentColor" />
        <path d={STROKES[1]} fill="currentColor" />
      </svg>
      <span className="h-px w-12 bg-current" />
    </div>
  );
}
