import { hallWarmed } from "@/lib/hall/preload";

/**
 * the visitor's first sign of intent on the hall: a pointer move or press, a touch, a key, a
 * focus, a wheel, or a bare click (a screen reader may press a button with nothing before it). The heavy scene waits for it, so a hard load of /hall paints its static gate
 * from the page chunk alone and stays inside the page budget. When a link into the hall already
 * warmed the chunks (`warmHall` on hover, touch or focus), the intent was shown there: run now.
 */
export const INTENT_EVENTS = [
  "pointermove",
  "pointerdown",
  "touchstart",
  "keydown",
  "focusin",
  "wheel",
  "click",
] as const;

/** the soft signs (a pointer passing, a focus, a wheel) that count only near the gate's buttons */
const SOFT = new Set<string>(["pointermove", "focusin", "wheel"]);

/**
 * `near`, when given, decides whether a soft sign is close enough to the way in (the gate's
 * buttons) to be intent: a pointer drifting over the poster does not fetch three.js, a pointer
 * reaching for «ادخل» or a focus on it does. A press, a touch or a key always counts.
 */
export function onFirstIntent(
  target: EventTarget,
  run: () => void,
  near?: (e: Event) => boolean,
): () => void {
  let done = false;
  const fire = (e?: Event) => {
    if (done) return;
    if (near && e && SOFT.has(e.type) && !near(e)) return;
    done = true;
    stop();
    run();
  };
  const stop = () => {
    for (const e of INTENT_EVENTS) target.removeEventListener(e, fire);
  };
  if (hallWarmed()) {
    fire();
    return () => {};
  }
  for (const e of INTENT_EVENTS) target.addEventListener(e, fire, { passive: true });
  return () => {
    done = true;
    stop();
  };
}
