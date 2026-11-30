/* The hall's one animation port. Every tween, timeline and delayed call in the hall goes through
   here, so the engine underneath can change without touching the scene. */
import gsap from "gsap";

export const to = (t, v) => gsap.to(t, v);
export const fromTo = (t, f, v) => gsap.fromTo(t, f, v);
export const set = (t, v) => gsap.set(t, v);
export const delayedCall = (s, fn) => gsap.delayedCall(s, fn);
export const timeline = (o) => gsap.timeline(o);
export function reducedMotion(on) {
  gsap.globalTimeline.timeScale(on ? 20 : 1);
}
export function killAll() {
  gsap.globalTimeline.getChildren(true, true, true).forEach((t) => t.kill());
  gsap.globalTimeline.timeScale(1);
}
