import { hallWarmed } from "@/lib/hall/preload";

/**
 * the visitor's first sign of intent on the hall: a pointer move or press, a touch, a key, a
 * focus or a wheel. The heavy scene waits for it, so a hard load of /hall paints its static gate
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
] as const;

export function onFirstIntent(target: EventTarget, run: () => void): () => void {
  let done = false;
  const fire = () => {
    if (done) return;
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
