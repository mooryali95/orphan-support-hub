/* The hall's one animation port. Every tween, timeline and delayed call in the hall goes through
   here, so the engine underneath can change without touching the scene.

   The clock is `animate` from motion (already shipped for the rest of the site), so the hall no
   longer carries a second animation engine. The port keeps the small GSAP-shaped surface the scene
   was written against: to / fromTo / set / delayedCall / timeline / killAll, the same named eases,
   autoAlpha, clearProps, overwrite, stagger, yoyo and repeat. Start values are read when a tween
   starts (not when it is created), so chained steps on one target hand over from where the last
   one ended. Under reduced motion a tween jumps to its end (duration 0) and waits shrink, so the
   order of events and every end state stay the same while nothing moves. */
import { animate, mix } from "motion";

/* ── Eases: the GSAP curves by name, as functions of progress 0..1 ── */
const powIn = (n) => (p) => p ** n;
const expoIn = (p) => (p ? 2 ** (10 * (p - 1)) : 0);
const sineIn = (p) => 1 - Math.cos((p * Math.PI) / 2);
const backIn = (s) => (p) => p * p * ((s + 1) * p - s);
const outOf = (f) => (p) => 1 - f(1 - p);
const inOutOf = (f) => (p) => (p < 0.5 ? f(p * 2) / 2 : 1 - f((1 - p) * 2) / 2);
const family = (f) => ({ in: f, out: outOf(f), inOut: inOutOf(f) });
const FAMILIES = {
  power1: family(powIn(2)),
  power2: family(powIn(3)),
  power3: family(powIn(4)),
  power4: family(powIn(5)),
  expo: family(expoIn),
  sine: family(sineIn),
};
export const EASES = { none: (p) => p, linear: (p) => p };
for (const [name, f] of Object.entries(FAMILIES))
  for (const [kind, fn] of Object.entries(f)) EASES[`${name}.${kind}`] = fn;
/* the nearest cubic-bezier of the common curves, for anyone moving a step to CSS */
export const EASE_CURVES = {
  "power3.out": [0.215, 0.61, 0.355, 1],
  "expo.out": [0.16, 1, 0.3, 1],
  "sine.inOut": [0.37, 0, 0.63, 1],
};
const DEFAULT_EASE = EASES["power1.out"]; // GSAP's default
export function easeOf(name) {
  if (typeof name === "function") return name;
  if (!name) return DEFAULT_EASE;
  if (EASES[name]) return EASES[name];
  const m = /^back\.(in|out|inOut)(?:\(([\d.]+)\))?$/.exec(name);
  if (m) {
    const f = family(backIn(m[2] ? Number(m[2]) : 1.70158));
    return (EASES[name] = f[m[1]]);
  }
  if (typeof console !== "undefined") console.warn(`tween: unknown ease ${name}`);
  return DEFAULT_EASE;
}

/* ── State ── */
let RM = false;
const RM_WAIT = 20; // waits shrink by this much under reduced motion (the old time scale)
const live = new Set(); // every running tween, timeline and delayed call
const owners = new WeakMap(); // target -> its running tweens, for overwrite
const xform = new WeakMap(); // element -> { x, y, rotation, scaleX, scaleY }

export function reducedMotion(on) {
  RM = !!on;
}
export function killAll() {
  [...live].forEach((h) => h.kill());
  RM = false;
}
export const activeCount = () => live.size;

const isEl = (t) => typeof Element !== "undefined" && t instanceof Element;
function targetsOf(t) {
  if (t == null) return [];
  if (typeof t === "string") return [...document.querySelectorAll(t)];
  if (Array.isArray(t)) return t.filter((x) => x != null);
  if (
    (typeof NodeList !== "undefined" && t instanceof NodeList) ||
    (typeof HTMLCollection !== "undefined" && t instanceof HTMLCollection)
  )
    return [...t];
  return [t];
}

/* ── A wait on motion's clock (the base of delays, delayed calls and timelines) ── */
function wait(seconds, fn) {
  const s = RM ? seconds / RM_WAIT : seconds;
  let done = false;
  if (!(s > 0)) {
    const h = { stop: () => (done = true) };
    Promise.resolve().then(() => !done && ((done = true), fn()));
    return h;
  }
  const c = animate(0, 1, {
    duration: s,
    ease: "linear",
    onComplete: () => !done && ((done = true), fn()),
  });
  return { stop: () => ((done = true), c.stop()) };
}

/* ── DOM values ── */
const TRANSFORM = new Set(["x", "y", "rotation", "scale", "scaleX", "scaleY"]);
function xformOf(el) {
  let t = xform.get(el);
  if (!t) {
    t = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 };
    const cs = getComputedStyle(el).transform;
    if (cs && cs !== "none" && typeof DOMMatrixReadOnly !== "undefined") {
      const m = new DOMMatrixReadOnly(cs);
      Object.assign(t, {
        x: m.m41,
        y: m.m42,
        rotation: (Math.atan2(m.b, m.a) * 180) / Math.PI,
        scaleX: Math.hypot(m.a, m.b),
        scaleY: Math.hypot(m.c, m.d),
      });
    }
    xform.set(el, t);
  }
  return t;
}
function writeXform(el) {
  const t = xform.get(el);
  el.style.transform =
    `translate(${t.x}px, ${t.y}px)` +
    (t.rotation ? ` rotate(${t.rotation}deg)` : "") +
    (t.scaleX !== 1 || t.scaleY !== 1 ? ` scale(${t.scaleX}, ${t.scaleY})` : "");
}
const cssName = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const num = (v, d = 0) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : d;
};

/* one animated value: `at(k)` writes the value at eased progress k */
function track(el, key, end) {
  if (!isEl(el)) {
    if (key === "attr" || typeof end !== "number") {
      return { at: (k) => k >= 1 && (el[key] = end) };
    }
    const from = Number(el[key]) || 0;
    return { at: (k) => (el[key] = from + (end - from) * k) };
  }
  if (key === "attr") {
    const parts = Object.entries(end).map(([a, v]) => {
      const from = num(el.getAttribute(a));
      return (k) => el.setAttribute(a, String(from + (Number(v) - from) * k));
    });
    return { at: (k) => parts.forEach((p) => p(k)) };
  }
  if (TRANSFORM.has(key)) {
    const t = xformOf(el);
    const keys = key === "scale" ? ["scaleX", "scaleY"] : [key];
    const from = keys.map((q) => t[q]);
    return {
      at: (k) => {
        keys.forEach((q, i) => (t[q] = from[i] + (Number(end) - from[i]) * k));
        writeXform(el);
      },
    };
  }
  if (key === "autoAlpha" || key === "opacity") {
    const from = num(getComputedStyle(el).opacity, 1);
    const auto = key === "autoAlpha";
    return {
      at: (k) => {
        const v = from + (Number(end) - from) * k;
        el.style.opacity = String(v);
        if (auto) el.style.visibility = v === 0 ? "hidden" : "inherit";
      },
    };
  }
  const name = cssName(key);
  const from = getComputedStyle(el).getPropertyValue(name);
  if (typeof end === "number" && /^-?[\d.]+/.test(from)) {
    const f = num(from);
    const unit = /^(opacity|z-index|stroke-dashoffset|font-weight)$/.test(name) ? "" : "px";
    return { at: (k) => el.style.setProperty(name, `${f + (end - f) * k}${unit}`) };
  }
  let blend = null;
  try {
    blend = mix(from, String(end));
  } catch {
    blend = null;
  }
  return {
    at: (k) => el.style.setProperty(name, blend && k < 1 ? String(blend(k)) : String(end)),
  };
}

const SPECIAL = new Set([
  "duration",
  "ease",
  "delay",
  "stagger",
  "onUpdate",
  "onComplete",
  "onStart",
  "overwrite",
  "yoyo",
  "repeat",
  "clearProps",
  "immediateRender",
]);
function split(vars) {
  const opts = {},
    props = {};
  for (const [k, v] of Object.entries(vars || {})) (SPECIAL.has(k) ? opts : props)[k] = v;
  return { opts, props };
}

function applyNow(els, props) {
  els.forEach((el) => Object.entries(props).forEach(([k, v]) => track(el, k, v).at(1)));
}
function clear(els, what) {
  if (!what) return;
  els.forEach((el) => {
    if (!isEl(el)) return;
    if (what === "all" || what === true) {
      el.style.cssText = "";
      xform.delete(el);
      return;
    }
    String(what)
      .split(",")
      .map((s) => s.trim())
      .forEach((p) => {
        if (TRANSFORM.has(p) || p === "transform") {
          el.style.removeProperty("transform");
          xform.delete(el);
        } else el.style.removeProperty(cssName(p === "autoAlpha" ? "opacity" : p));
      });
  });
}
function own(els, h) {
  els.forEach((el) => {
    if (el == null || typeof el !== "object") return;
    let s = owners.get(el);
    if (!s) owners.set(el, (s = new Set()));
    s.add(h);
  });
}
function disown(els, h) {
  els.forEach((el) => el && typeof el === "object" && owners.get(el)?.delete(h));
}
export function killTweensOf(target) {
  targetsOf(target).forEach((el) => {
    const s = el && typeof el === "object" && owners.get(el);
    if (s) [...s].forEach((h) => h.kill());
  });
}

/* ── A tween ── */
function run(targets, fromVars, vars, hooks = {}) {
  const els = targetsOf(targets);
  const { opts, props } = split(vars);
  if (opts.overwrite === true || opts.overwrite === "auto") killTweensOf(els);
  if (fromVars) applyNow(els, split(fromVars).props); // fromTo renders its start at once
  const ease = easeOf(opts.ease);
  const repeat = opts.repeat ?? 0;
  const dur = RM ? 0 : (opts.duration ?? 0.5);
  const stagger = RM ? 0 : (opts.stagger ?? 0);
  const span = dur + stagger * Math.max(0, els.length - 1);
  // a yoyo that repeats an odd number of times comes home to its start
  const endsAtStart = opts.yoyo && repeat > 0 && repeat % 2 === 1;
  let tracks = null,
    clock = null;
  const h = {
    active: true,
    kill() {
      if (!h.active) return;
      h.active = false;
      clock?.stop();
      live.delete(h);
      disown(els, h);
      hooks.onEnd?.();
    },
    isActive: () => h.active,
  };
  live.add(h);
  own(els, h);
  const draw = (t) => {
    els.forEach((el, i) => {
      const local =
        dur > 0 ? Math.min(1, Math.max(0, (t - i * stagger) / dur)) : t >= i * stagger ? 1 : 0;
      const k = ease(local);
      tracks[i].forEach((tr) => tr.at(k));
    });
    opts.onUpdate?.();
  };
  const finish = () => {
    if (!h.active) return;
    if (endsAtStart) {
      tracks.forEach((ts) => ts.forEach((tr) => tr.at(ease(0))));
      opts.onUpdate?.();
    } else draw(span);
    clear(els, opts.clearProps);
    h.active = false;
    live.delete(h);
    disown(els, h);
    hooks.onEnd?.();
    opts.onComplete?.();
  };
  const begin = () => {
    if (!h.active) return;
    tracks = els.map((el) => Object.entries(props).map(([k, v]) => track(el, k, v)));
    opts.onStart?.();
    if (!(span > 0) || (RM && repeat !== 0)) return finish();
    clock = animate(0, span, {
      duration: span,
      ease: "linear",
      repeat: repeat < 0 ? Infinity : repeat,
      repeatType: opts.yoyo ? "reverse" : "loop",
      onUpdate: (t) => h.active && draw(t),
      onComplete: finish,
    });
  };
  const delay = opts.delay ?? 0;
  if (delay > 0) clock = wait(delay, begin);
  else begin();
  return h;
}

export const to = (t, vars) => run(t, null, vars);
export const fromTo = (t, from, vars) => run(t, from, vars);
export function set(t, vars) {
  const els = targetsOf(t);
  const { opts, props } = split(vars);
  applyNow(els, props);
  clear(els, opts.clearProps);
}
export function delayedCall(seconds, fn) {
  const h = {
    active: true,
    kill() {
      if (!h.active) return;
      h.active = false;
      w.stop();
      live.delete(h);
    },
    isActive: () => h.active,
  };
  live.add(h);
  const w = wait(seconds, () => {
    if (!h.active) return;
    h.active = false;
    live.delete(h);
    fn();
  });
  return h;
}

/* ── A timeline: steps placed at absolute times, "<" (with the previous step) and "<0.3" ── */
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
export function timeline(o = {}) {
  const t0 = now();
  const base = o.delay ?? 0;
  let end = 0,
    last = 0,
    open = 0,
    settled = false;
  const kids = new Set();
  const tl = {
    active: true,
    isActive: () => tl.active,
    kill() {
      if (!tl.active) return;
      tl.active = false;
      live.delete(tl);
      [...kids].forEach((k) => k.kill());
    },
    to: (t, v, pos) =>
      place(pos, spanOf(t, v), (d, done) =>
        run(t, null, { ...v, delay: d + (v.delay ?? 0) }, { onEnd: done }),
      ),
    fromTo: (t, f, v, pos) =>
      place(pos, spanOf(t, v), (d, done) =>
        run(t, f, { ...v, delay: d + (v.delay ?? 0) }, { onEnd: done }),
      ),
    set: (t, v, pos) =>
      place(pos, 0, (d, done) => run(t, null, { ...v, duration: 0, delay: d }, { onEnd: done })),
    add: (fn, pos) =>
      place(pos, 0, (d, done) => {
        const c = delayedCall(d, () => {
          fn();
          done();
        });
        const kill = c.kill;
        c.kill = () => {
          if (c.active) done();
          kill();
        };
        return c;
      }),
  };
  live.add(tl);
  // steps are placed in the same task that made the timeline; after that, an empty one is done
  Promise.resolve().then(() => ((settled = true), check()));
  function spanOf(t, v) {
    const n = targetsOf(t).length;
    return (v.delay ?? 0) + (v.duration ?? 0.5) + (v.stagger ?? 0) * Math.max(0, n - 1);
  }
  function at(pos) {
    if (typeof pos === "number") return pos;
    if (typeof pos === "string") {
      const m = /^<(-?[\d.]+)?$/.exec(pos);
      if (m) return last + (m[1] ? Number(m[1]) : 0);
      const r = /^([+-])=([\d.]+)$/.exec(pos);
      if (r) return end + (r[1] === "+" ? 1 : -1) * Number(r[2]);
    }
    return end;
  }
  function check() {
    if (settled && open === 0 && tl.active) {
      tl.active = false;
      live.delete(tl);
      o.onComplete?.();
    }
  }
  function place(pos, span, start) {
    const s = Math.max(0, at(pos));
    last = s;
    end = Math.max(end, s + span);
    if (!tl.active) return tl;
    const elapsed = ((now() - t0) / 1000) * (RM ? RM_WAIT : 1);
    open++;
    let closed = false,
      child = null;
    const done = () => {
      if (closed) return;
      closed = true;
      open--;
      kids.delete(child);
      check();
    };
    child = start(Math.max(0, base + s - elapsed), done);
    if (!closed) kids.add(child);
    return tl;
  }
  return tl;
}
