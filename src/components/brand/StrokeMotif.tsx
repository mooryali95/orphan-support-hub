import { cn } from "@/lib/utils";

/**
 * Kahatayn's «//»: two slanted strokes, the platform's own signature, drawn in the product
 * palette through currentColor. It is not taken from WAMY's logo, and it is not the VerifiedSeal
 * (a ring with a tick and level pips), so neither the seal nor WAMY's mark is ever read into it.
 *
 * Restraint (AGENTS.md, Ownership): it appears only as the statement letterhead divider, never
 * behind body text, forms, child cards or photos. It is a mark, not an arrow, so it is never
 * mirrored. The `stroke-motif` class hides it under forced-colors and prefers-contrast: more.
 */
const STROKES = [
  "M8.6 22.6 13.4 9.4h3.2l-4.8 13.2Z",
  "M15.4 22.6 20.2 9.4h3.2l-4.8 13.2Z",
] as const;

/** The «//» set on a rule: a small knockout over its surface's own border line. */
export function StrokeRule({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("stroke-motif flex justify-center text-primary", className)}
    >
      <svg viewBox="8 8 16 16" className="size-4 bg-background px-0.5" focusable="false">
        <path d={STROKES[0]} fill="currentColor" />
        <path d={STROKES[1]} fill="currentColor" opacity={0.55} />
      </svg>
    </div>
  );
}
