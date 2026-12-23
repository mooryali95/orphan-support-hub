#!/usr/bin/env node
// قاعة الأثر كما يراها الزائر فعلاً: المشهد الحقيقي برسمٍ برمجي (SwiftShader)، لا غلافه وحده.
// يفشل على: خطأ صفحة؛ تباين نصّ دون 4.5 (3 للكبير) مقيسٍ على بكسلات اللقطة لا على متغيّرات CSS؛
// فرق لونٍ بين جهازٍ فاتح وداكن بعد الدخول؛ رأسٍ منضغط أو مغطٍّ لشريط الزمن؛ اسم دولةٍ تفتح لمسته
// دولةً أخرى؛ لوحٍ أو تعليقٍ يغطّي ما تحته أو يقصّ زرّاً من أزراره؛ وطريق لوحة المفاتيح وحدها من
// الباب إلى دولةٍ والعودة؛ وإشعار ضياع الرسم الذي لا يبقى تحته ما يأخذ التركيز.
//
//   npm run build && (node scripts/serve-worker.mjs &) && node scripts/e2e-hall-scene.mjs
//   BASE_URL=http://127.0.0.1:5173 node scripts/e2e-hall-scene.mjs
//   ONLY=phone,live,gate,lost,tablet,desktop,keyboard node scripts/e2e-hall-scene.mjs
import { createRequire } from "node:module";
import { inflateSync } from "node:zlib";
import { baseUrl } from "./build-output.mjs";
import { startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-hall-scene", 8);

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = baseUrl();
const STAGE_MS = 60_000; // a software drawn stage on a busy machine; every wait ends on its state
const TRIAL = "/hall?try=1&from=%2Ftry%2Fsupport";
const failures = [];
const fail = (what, why) => {
  failures.push(`${what}: ${why}`);
  console.error(`✗ ${what}: ${why}`);
};
const ok = (what) => console.log(`✓ ${what}`);
const check = (what, bad) => (bad ? fail(what, bad) : ok(what));

/* ── the painted picture ─────────────────────────────────────────────────────────────────── */

/** a screenshot's pixels (PNG as Chromium writes it: 8 bit, RGB or RGBA, not interlaced) */
function pixels(png) {
  const width = png.readUInt32BE(16),
    height = png.readUInt32BE(20),
    n = png[25] === 6 ? 4 : 3,
    parts = [];
  for (let at = 8; at < png.length;) {
    const len = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT")
      parts.push(png.subarray(at + 8, at + 8 + len));
    at += len + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)),
    row = width * n,
    out = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= n ? out[y * row + x - n] : 0,
        b = y ? out[(y - 1) * row + x] : 0,
        c = x >= n && y ? out[(y - 1) * row + x - n] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c,
          [da, db, dc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        add = da <= db && da <= dc ? a : db <= dc ? b : c;
      }
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + add;
    }
  }
  return {
    width,
    height,
    at: (x, y) => out.subarray((y * width + x) * n, (y * width + x) * n + 3),
  };
}
const channel = (v) => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

/** every text the visitor can see now, with its own colour, and which part of the hall it is */
function texts() {
  const PARTS = {
    gate: "#gate *",
    notice: ".gl-lost *",
    caption: "#caption",
    title: "#panel h2",
    legend: "#legend *",
    timeline: "#timeline *",
    label: ".lbl, .lbl *",
    chosen: "#panel [aria-pressed=true], #panel [aria-pressed=true] *, #panel [aria-selected=true]",
    option:
      "#panel [aria-pressed=false], #panel [aria-pressed=false] *, #panel [aria-selected=false]",
    button: "#panel button, #panel .cta, #panel .ghost, #hallNav button",
    header: "#hud *",
    hint: "#hint",
    text: "#panel *, #impact *",
  };
  const out = [];
  const walk = document.createTreeWalker(document.querySelector(".hall"), NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const el = node.parentElement;
    if (!node.data.trim() || el.closest("style, option, .sr-only, .skip, .hall-skip")) continue;
    const css = getComputedStyle(el);
    if (css.visibility !== "visible" || el.closest(":disabled")) continue;
    let alpha = 1;
    for (let up = el; up; up = up.parentElement) alpha *= Number(getComputedStyle(up).opacity);
    if (alpha < 0.98) continue; // on its way in or out: what stays is measured
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()]
      .map((r) => [r.left, r.top, r.right, r.bottom].map(Math.round))
      .filter(([l, t, r, b]) => {
        if (r - l < 3 || b - t < 3 || l < 0 || t < 0 || r > innerWidth || b > innerHeight)
          return false;
        const top = document.elementFromPoint((l + r) / 2, (t + b) / 2);
        return top && (el.contains(top) || top.contains(el));
      });
    if (!rects.length) continue;
    const part = Object.keys(PARTS).find((k) => el.matches(PARTS[k]));
    if (!part) continue;
    const [r, g, b, a = 1] = css.color.match(/[\d.]+/g).map(Number);
    const size = parseFloat(css.fontSize);
    out.push({
      part,
      text: node.data.trim().slice(0, 40),
      color: [r, g, b],
      alpha: a,
      large: size >= 24 || (size >= 18.66 && Number(css.fontWeight) >= 700),
      rects,
    });
  }
  return out;
}
/** what a sheet can do that a style element cannot under the site's policy */
const withSheet = (page, rules, on) =>
  page.evaluate(
    ([rules, on]) => {
      window.__e2e ??= {};
      const sheet = (window.__e2e[rules] ??= new CSSStyleSheet());
      if (!sheet.cssRules.length) sheet.replaceSync(rules);
      document.adoptedStyleSheets = on
        ? [...document.adoptedStyleSheets, sheet]
        : document.adoptedStyleSheets.filter((s) => s !== sheet);
    },
    [rules, on],
  );
// every part answers the hit test while it is measured, so a covered text is told from a seen one
const TOUCH =
  ".hall #legend, .hall #hint, .hall #caption, .hall .lbl:not(.off) { pointer-events: auto !important }";
const BARE =
  ".hall, .hall * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; transition: none !important }";

/** the text's contrast against the pixels painted behind it: the same picture without its words.
    One pixel in ten may be worse (an edge, a dot of light), a word on a wrong ground never is. */
async function contrast(page, where, need) {
  const list = [];
  let missing = need;
  // a needed text that changed while it was read (the film's caption) is read again as it is now
  for (let i = 0; i < 4 && missing.length; i++) {
    list.push(...(await readContrast(page)));
    missing = need.filter((p) => !list.some((t) => t.part === p));
  }
  const bad = list
    .filter((t) => t.ratio < (t.large ? 3 : 4.5))
    .map((t) => `${t.part} «${t.text}» ${t.ratio.toFixed(2)}`);
  if (missing.length) bad.push(`nothing measured for: ${missing.join(", ")}`);
  const worst = Math.min(...list.map((t) => t.ratio));
  check(
    `${where}: ${list.length} texts readable (worst ${worst.toFixed(2)})`,
    bad.length && bad.slice(0, 8).join(" | "),
  );
}
/** the colours have arrived and the page has painted what it holds: a slow machine draws a frame in
    seconds, and until then a reading sees half a transition or a picture from before the change */
const painted = (page) =>
  page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame);
    await frame();
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished),
    );
    await frame();
    await frame();
  });
/** one reading: every text that stood still through it, with its ratio */
async function readContrast(page) {
  await withSheet(page, TOUCH, true);
  await painted(page);
  const before = await page.evaluate(texts);
  await withSheet(page, BARE, true);
  await painted(page);
  const img = pixels(await page.screenshot());
  await withSheet(page, BARE, false);
  // a word that moved meanwhile was not over the pixels read for it
  const after = new Set((await page.evaluate(texts)).map((t) => t.text + t.rects));
  const list = before.filter((t) => after.has(t.text + t.rects));
  await withSheet(page, TOUCH, false);
  return list.map((t) => {
    const seen = [];
    for (const [l, top, r, b] of t.rects)
      for (let y = top; y < b; y += 2)
        for (let x = l; x < r; x += 2) {
          const under = img.at(x, y),
            ink = lum(t.color.map((v, i) => v * t.alpha + under[i] * (1 - t.alpha))),
            ground = lum(under);
          seen.push((Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05));
        }
    seen.sort((a, b) => a - b);
    return { ...t, ratio: seen[Math.floor(seen.length / 10)] };
  });
}

/* ── the same night hall on every device ─────────────────────────────────────────────────── */

/** what each part of the hall is painted with now (kept), and which parts another theme repaints */
const readStyles = (keep) => {
  const read = (el) => {
    const s = getComputedStyle(el);
    return [
      s.color,
      s.backgroundColor,
      s.backgroundImage,
      // the site gives every element a border colour: it counts where a border is drawn
      parseFloat(s.borderTopWidth) ? s.borderTopColor : "",
      s.animationName === "none" ? s.boxShadow : "",
      s.colorScheme,
    ].join(" ");
  };
  const moved = () =>
    window.__night
      .filter(([el, was]) => el.isConnected && !el.closest("#gate, #cursor") && read(el) !== was)
      .map(([el]) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${el.className}`);
  if (!keep) return { "the other system theme": moved() };
  const all = [document.querySelector(".hall"), ...document.querySelectorAll(".hall *")];
  window.__night = all.map((el) => [el, read(el)]);
  // the site's own stored choice, each way, read in this same moment
  const site = document.documentElement.classList;
  site.remove("theme-auto");
  const light = moved();
  site.add("dark");
  const dark = moved();
  site.remove("dark");
  site.add("theme-auto");
  return { "the site's light theme": light, "the site's dark theme": dark };
};
/** a colour on its way (150ms on some buttons) is neither theme's: read only once it has arrived */
const landed = (page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished.catch(() => {})),
    ).then(() => {}),
  );
/** the system's scheme and the site's stored choice, each way: not one colour may move */
async function sameEverywhere(page, where, opened) {
  let bad = [];
  // a part the scene is moving at this very moment is read again
  for (let i = 0; i < 3; i++) {
    await landed(page);
    const stored = await page.evaluate(readStyles, true);
    await page.emulateMedia({ colorScheme: opened === "light" ? "dark" : "light" });
    await landed(page);
    const system = await page.evaluate(readStyles, false);
    await page.emulateMedia({ colorScheme: opened });
    bad = Object.entries({ ...stored, ...system }).filter(([, moved]) => moved.length);
    if (!bad.length) break;
  }
  check(
    `${where}: the same colours under every theme`,
    bad.map(([theme, moved]) => `${theme} recolours ${moved.slice(0, 5).join(", ")}`).join("; "),
  );
}

/* ── the bar, the time rail, the key and the floor's buttons ───────────────────────────────────────────────────────────── */

const barReport = (touch) => {
  const box = (el) => el?.getBoundingClientRect();
  const shown = (el) => !!el && box(el).width > 0 && getComputedStyle(el).visibility === "visible";
  const q = (s) => document.querySelector(s);
  const bad = [];
  const hud = box(q("#hud"));
  if (hud.height > 104) bad.push(`the bar is ${Math.round(hud.height)}px tall`);
  const logo = q(".hall-owner-plate img"),
    line = q(".hall-owner-line");
  const phone = innerWidth <= 760,
    least = touch ? 43.5 : 24; // a finger's target, a mouse's
  if (phone) {
    if (shown(logo)) bad.push("the owner's logo is on a phone's bar");
    if (!shown(line)) bad.push("the owner's line is missing");
    else if (box(line).width < 60 || line.scrollWidth > line.clientWidth + 1)
      bad.push(`the owner's line is squashed (${Math.round(box(line).width)}px)`);
  } else {
    const { width, height } = box(logo);
    if (!shown(logo) || height < 28 || Math.abs(width / height - 640 / 179) > 0.1)
      bad.push(`the owner's logo is ${Math.round(width)}×${Math.round(height)}`);
  }
  const chip = q(".brand-mark");
  const range = document.createRange();
  range.selectNodeContents(chip);
  const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  if (!shown(chip) || lines !== 1 || box(chip).height > 30)
    bad.push("the sample chip is not one line");
  const parts = [...document.querySelectorAll("#hud a, #hud button, #hud .brand-mark, #steps")]
    .filter(shown)
    .map((el) => [el.id || el.className || el.tagName, box(el), el.matches("a, button")]);
  for (const [name, r, control] of parts) {
    if (r.left < 0 || r.right > innerWidth) bad.push(`${name} leaves the screen`);
    if (control && (r.width < least || r.height < least))
      bad.push(`${name} is ${Math.round(r.width)}×${Math.round(r.height)}`);
    for (const [other, o] of parts)
      if (
        o !== r &&
        o.left < r.right - 1 &&
        o.right > r.left + 1 &&
        o.top < r.bottom &&
        o.bottom > r.top
      )
        bad.push(`${name} overlaps ${other}`);
  }
  // whatever else gives its place, the menu and the way back stay in the row
  if (phone && !shown(q(".hall-menu-btn"))) bad.push("no menu button");
  if (q("[data-hall-back]") && !shown(q("[data-hall-back]"))) bad.push("no way back");
  if (document.documentElement.scrollWidth > innerWidth) bad.push("the page scrolls sideways");
  return [...new Set(bad)].join("; ");
};
/** the time rail takes the hand, the key is whole (or out of the way), the floor's buttons stand clear */
const railReport = () => {
  const bad = [];
  const box = (sel) => document.querySelector(sel)?.getBoundingClientRect();
  const over = (a, b) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const key = document.getElementById("legend"),
    glass = box("#panel.on"),
    rail = box("#timeline");
  if (key && glass && getComputedStyle(key).visibility === "visible") {
    const k = key.getBoundingClientRect();
    for (const [name, o] of [
      ["the panel", glass],
      ["the time rail", rail],
    ])
      if (over(k, o))
        bad.push(`${name} covers the key (${Math.round(k.top)}..${Math.round(k.bottom)})`);
  }
  if (glass && over(glass, rail))
    bad.push(`the panel covers ${Math.round(rail.bottom - glass.top)}px of the time rail`);
  const top = (el, x, y) => {
    const at = document.elementFromPoint(x, y);
    return at === el || el.contains(at) ? null : at?.id || at?.className || "nothing";
  };
  for (const id of ["tlRange", "tlPlay"]) {
    const el = document.getElementById(id),
      r = el.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 90) bad.push(`${id} is ${r.width | 0}×${r.height | 0}`);
    for (const k of [0.04, 0.5, 0.96]) {
      const cover = top(el, r.left + r.width * k, r.top + r.height / 2);
      if (cover) bad.push(`${id} is under ${cover} at ${k * 100}%`);
    }
  }
  return bad.join("; ");
};

/** the panel holds what it offers: none of its controls runs out past its side */
const panelReport = () => {
  const panel = document.querySelector("#panel.on"),
    box = panel?.getBoundingClientRect();
  return [...(panel?.querySelectorAll("a, button, input, select") ?? [])]
    .map((el) => [el.textContent.trim().slice(0, 30) || el.id, el.getBoundingClientRect()])
    .filter(([, r]) => r.width && (r.left < box.left - 1 || r.right > box.right + 1))
    .map(([name]) => `«${name}» runs out of the panel`)
    .join("; ");
};

/** the floor's bar with a screen open beside it: each of its buttons can be pressed, and no rule
    stands before the two that fell to a second row */
const floorReport = () => {
  const two = document.querySelector(".hall-do"),
    fell =
      two.getBoundingClientRect().top >= two.previousElementSibling.getBoundingClientRect().bottom;
  const bad = [...document.querySelectorAll("#hallNav button")]
    .map((b) => [b.textContent.trim(), b.getBoundingClientRect()])
    .filter(([, r]) => r.width)
    .filter(([, r]) =>
      [r.left + 4, r.right - 4].some(
        (x) => !document.elementFromPoint(x, (r.top + r.bottom) / 2)?.closest("#hallNav button"),
      ),
    )
    .map(([name]) => `«${name}» is covered`);
  if (fell && parseFloat(getComputedStyle(two).borderInlineStartWidth))
    bad.push("a stray rule stands before the second row");
  return bad.join("; ");
};
/** the film's caption stands on its own band: nothing readable of the hall reaches under it */
const filmReport = () => {
  const band = document.getElementById("caption").getBoundingClientRect();
  return ["#panel", "#impact:not([hidden])", "#legend", "#timeline"]
    .map((s) => [s, document.querySelector(s)])
    .filter(([, el]) => el && getComputedStyle(el).visibility === "visible")
    .filter(([, el]) => el.getBoundingClientRect().bottom > band.top)
    .map(([s]) => `${s} runs under the caption`)
    .join("; ");
};

/* ── moving through the hall ─────────────────────────────────────────────────────────────── */

async function open(browser, path, { width, height, touch = false, scheme, still = false }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    locale: "ar",
    colorScheme: scheme,
    reducedMotion: still ? "reduce" : "no-preference",
  });
  /* the picture in its light tier and at a quarter or a sixteenth of its pixels, which a software
     renderer draws in time; the page over it (bar, panels, names) keeps its own full pixels */
  await ctx.addInitScript(
    (ratio) => {
      Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 2 });
      Object.defineProperty(window, "devicePixelRatio", { get: () => ratio });
      // slow frames move the camera by the time that passed; the first ninety count as fast ones,
      // or the hall would step to another resolution after them (`adapt` in hall-scene.js)
      let drawn = 0;
      const entered = () => document.querySelector(".hall")?.dataset.stage !== "gate";
      Object.defineProperty(window, "__DTCAP", {
        get: () => (entered() && drawn++ < 95 ? 0.025 : 0.5),
      });
      // the film turns its captions by the clock, faster than a slow machine is read: held on one
      // (`__hold`), its next step waits
      const later = window.setTimeout.bind(window);
      window.setTimeout = (fn, ms, ...args) => {
        if (typeof fn !== "function" || !(ms >= 4000)) return later(fn, ms, ...args);
        const due = () => (window.__hold ? later(due, 100) : fn(...args));
        return later(due, ms);
      };
    },
    width > 760 ? 0.25 : 0.5,
  );
  const page = withTimeouts(await ctx.newPage());
  const name = `${path.includes("live") ? "live" : "trial"} ${width} ${scheme}`;
  page.on("pageerror", (e) => fail(name, `page error: ${String(e).slice(0, 200)}`));
  await page.goto(BASE + path, { waitUntil: "load" });
  return { page, name, touch };
}
const stage = (page, s) =>
  page.waitForFunction((s) => document.querySelector(".hall").dataset.stage === s, s, {
    timeout: STAGE_MS,
  });
const panelHas = (page, sel) =>
  page.waitForSelector(`#panel.on ${sel}`, { state: "attached", timeout: STAGE_MS });
/** the picture stands: the names, the panel and the bar are where they were some frames ago */
async function still(page) {
  const places = () => {
    // a hand on the hall: untouched for four seconds, its camera would begin to drift
    document.querySelector(".hall").dispatchEvent(new Event("touchstart"));
    return [...document.querySelectorAll(".lbl, #panel, #timeline, #legend, #hud")]
      .map((el) => {
        const r = el.getBoundingClientRect(),
          s = getComputedStyle(el);
        return [Math.round(r.x / 3), Math.round(r.y / 3), Math.round(r.height), s.opacity].join();
      })
      .join(" ");
  };
  let was = "",
    same = 0;
  for (const until = Date.now() + STAGE_MS / 2; Date.now() < until && same < 2;) {
    const now = await page.evaluate(places);
    same = now === was ? same + 1 : 0;
    was = now;
    if (same < 2) await Promise.all([painted(page), page.waitForTimeout(180)]);
  }
}
/** a press on the gate, again until the page has taken it (before hydration it is lost) */
async function knock(page, press) {
  const taken = () =>
    !!document.querySelector(".gate-actions [aria-busy=true]") ||
    document.querySelector(".hall").dataset.night !== undefined;
  for (let i = 0; i < 40 && !(await page.evaluate(taken)); i++) {
    await press();
    await page.waitForTimeout(250);
  }
}
/** the way in, and every look the bar had on it */
async function enter(page, press) {
  await page.evaluate(() => {
    const seen = (window.__bar = []);
    const root = document.querySelector(".hall");
    const look = () => {
      const s = getComputedStyle(document.getElementById("hud"));
      const now = `${getComputedStyle(root).colorScheme} ${s.backgroundImage}`;
      if (seen.at(-1) !== now) seen.push(now);
      if (root.dataset.stage === "gate") requestAnimationFrame(look);
    };
    look();
  });
  await knock(page, press);
  await stage(page, "hall");
  return page.evaluate(() => window.__bar);
}
/** the names that are up, clear of the bar and of the panel, and the names that are not */
const names = (sel) => {
  const panel = document.querySelector("#panel.on")?.getBoundingClientRect();
  const floor = innerWidth <= 760 && panel ? panel.top : innerHeight;
  const side = innerWidth > 760 && panel ? panel.left : innerWidth;
  return [...document.querySelectorAll(sel)].map((el) => {
    const r = el.getBoundingClientRect(),
      s = getComputedStyle(el),
      x = (r.left + r.right) / 2,
      y = (r.top + r.bottom) / 2;
    return {
      text: el.textContent.trim(),
      x,
      y,
      up: s.opacity > 0.9 && x > 4 && x < side - 4 && y > 4 && y < floor - 4,
      ghost: s.opacity < 0.1 && s.pointerEvents !== "none",
    };
  });
};
/** the names that are not up and would still take a touch, on whichever stage this is */
async function unseen(page, where) {
  const ghosts = (await page.evaluate(names, ".lbl")).filter((n) => n.ghost);
  check(`${where}: no unseen name takes a touch`, ghosts.length && `${ghosts.length} do`);
}
const chosen = () =>
  document.querySelector("#panel [data-co][aria-pressed=true]")?.textContent.trim() ?? "";
/** touches `count` names, each once the globe has come to rest after the one before it */
async function touchNames(page, where, press, count) {
  const done = new Set(),
    bad = [];
  while (done.size < count) {
    await still(page);
    const list = await page.evaluate(names, ".lbl.g");
    const n = list.find((n) => n.up && !done.has(n.text));
    if (!n) {
      bad.push(`only ${done.size} names to touch`);
      break;
    }
    done.add(n.text);
    const was = await page.evaluate(chosen);
    await press(n.x, n.y);
    // it opened something: its own country, or another in its place
    const opened = await page
      .waitForFunction(
        ([t, was]) => {
          const now = document
            .querySelector("#panel [data-co][aria-pressed=true]")
            ?.textContent.trim();
          return now && (now === t || now !== was) && now;
        },
        [n.text, was],
        { timeout: STAGE_MS },
      )
      .then((now) => now.jsonValue())
      .catch(() => "");
    if (opened === n.text) continue;
    bad.push(`«${n.text}» opened «${opened}»`);
    if (!opened) break;
  }
  check(`${where}: a touch on each of ${done.size} names opens its own country`, bad.join("; "));
}

/* ── the walks ───────────────────────────────────────────────────────────────────────────── */

/** gate, hall, world, a country, support, impact, as a hand does it */
async function walk(browser, { width, height, touch, scheme }) {
  const { page, name } = await open(browser, TRIAL, { width, height, touch, scheme });
  const press = touch ? (x, y) => page.touchscreen.tap(x, y) : (x, y) => page.mouse.click(x, y);
  const use = (sel) => (touch ? page.tap(sel) : page.click(sel));
  const measure = async (at, need) => {
    await still(page);
    await contrast(page, `${name} ${at}`, need);
    await sameEverywhere(page, `${name} ${at}`, scheme);
    check(`${name} ${at}: the bar is whole`, await page.evaluate(barReport, touch));
    check(`${name} ${at}: the panel holds its controls`, await page.evaluate(panelReport));
    await unseen(page, `${name} ${at}`);
  };

  await contrast(page, `${name} gate`, ["header", "gate"]);
  const bar = await enter(page, () => use("#enter").catch(() => {}));
  const turns = bar.length - 1;
  check(
    `${name}: the bar turns ${turns} time(s) on the way in`,
    turns > (scheme === "light" ? 1 : 0) && bar.map((b) => b.slice(0, 60)).join(" → "),
  );
  await measure("hall", ["header", "button"]);

  await use("#hallPick");
  await stage(page, "world");
  await panelHas(page, "[data-co]");
  await page.waitForSelector(".lbl.g:not(.off)", { state: "attached", timeout: STAGE_MS });
  await measure("world", ["header", "title", "text", "label", "option"]);
  if (touch) await menu(page, name);
  await touchNames(page, `${name} world`, press, touch ? 6 : 2);
  if (!touch) {
    // the visitor turns the globe: what was at the front goes behind, and what is touched opens
    await page.mouse.move(width * 0.35, height * 0.5);
    await page.mouse.down();
    await page.mouse.move(width * 0.35 + 220, height * 0.5 + 10, { steps: 6 });
    await page.mouse.up();
    await touchNames(page, `${name} world turned`, press, 2);
  }
  await still(page);
  await contrast(page, `${name} a country chosen`, ["title", "text", "label", "button"]);

  if (touch) {
    // both presses before the next frame, as on a phone that draws slowly: neither is lost
    await page.evaluate(() => {
      document.querySelector("#panel [data-co=LK]").click();
      document.querySelector("#enterCo").click();
    });
  } else {
    await use("#panel [data-co=LK]");
    await use("#enterCo");
  }
  await stage(page, "country");
  await panelHas(page, "ul.cities");
  await measure("country", ["title", "text", "legend", "timeline"]);
  check(`${name} country: the year can be touched`, await page.evaluate(railReport));
  // 664 and 667: the heights a browser's own bars leave; then phones held sideways, small and large
  for (const [w, h] of touch
    ? [
        [320, 568],
        [412, 915],
        [430, 932],
        [360, 664],
        [375, 667],
        [568, 320],
      ]
    : [[844, 390]]) {
    await page.setViewportSize({ width: w, height: h });
    await still(page);
    const bad = [await page.evaluate(barReport, touch), await page.evaluate(railReport)];
    check(
      `${name} country at ${w}×${h}: the bar and the key are whole, the year can be touched`,
      bad.filter(Boolean).join("; "),
    );
  }
  await page.setViewportSize({ width, height });
  if (!touch) {
    // inside a country too: a region's name opens that region, and a drag from it turns the country
    await still(page);
    const second = async () =>
      (await page.evaluate(names, ".lbl:not(.g)")).find(
        (n) => n.up && !n.text.startsWith("كولومبو"),
      );
    const from = await second();
    if (from) {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 90, from.y, { steps: 5 });
      await page.mouse.up();
      await still(page);
    }
    const other = await second();
    if (!from || !other) fail(`${name} country`, "no second region's name to touch");
    else {
      const turned = Math.hypot(other.x - from.x, other.y - from.y);
      check(
        `${name} country: a drag that starts on a name turns it`,
        turned < 12 && `it moved ${Math.round(turned)}px`,
      );
      await press(other.x, other.y);
      const region = other.text.split("·")[0].trim();
      await page
        .waitForFunction((t) => document.querySelector("#legend").textContent.includes(t), region, {
          timeout: STAGE_MS,
        })
        .then(() => ok(`${name} country: a touch on «${region}» opens it`))
        .catch(() => fail(`${name} country`, `a touch on «${region}» did not open it`));
    }
  }

  await use("#toSupport");
  await stage(page, "support");
  await panelHas(page, "[data-kind]");
  await use("#panel [data-kind=qualification]").catch(() => {});
  await measure("support", ["title", "text", "chosen", "option"]);
  await use("#pay");
  await stage(page, "impact");
  await page.waitForSelector("#impact:not([hidden]) .story-tabs", { timeout: STAGE_MS });
  await measure("impact", ["title", "text"]);
  await page.context().close();
}

const stands = () => document.querySelector(".hall").dataset.stage;
/** the bar's one menu: by touch, by keyboard, closed by Escape (alone) and by a press outside */
async function menu(page, where) {
  const bad = [];
  const isOpen = () => page.locator(".hall-menu-btn[aria-expanded=true]").count();
  const items = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("#hallMenu a, #hallMenu button")]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width)
        .map((r) => {
          const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          return r.height >= 43.5 && !!at?.closest("#hallMenu");
        }),
    );
  await page.tap(".hall-menu-btn");
  const list = await items();
  // the figure view, the language and «أثري»
  if (list.length !== 3 || list.includes(false)) bad.push(`its controls: ${JSON.stringify(list)}`);
  await contrast(page, `${where} the menu`, ["header"]);
  // a press outside closes it and does nothing else, even on a country's name
  const was = [await page.evaluate(stands), await page.evaluate(chosen)].join();
  const sheet = await page.locator("#hallMenu").boundingBox();
  const name = (await page.evaluate(names, ".lbl.g")).find(
    (n) => n.up && n.y > sheet.y + sheet.height + 30,
  );
  if (!name) bad.push("no name to press outside the menu");
  else await page.touchscreen.tap(name.x, name.y);
  await page.waitForTimeout(300); // what the press would have opened behind it
  if (await isOpen()) bad.push("a press outside leaves it open");
  const onButton = () => page.evaluate(() => document.activeElement.matches(".hall-menu-btn"));
  if (!(await onButton())) bad.push("a press outside loses the focus");
  const now = [await page.evaluate(stands), await page.evaluate(chosen)].join();
  if (now !== was) bad.push(`a press outside also acted on the hall: ${was} → ${now}`);
  await page.focus(".hall-menu-btn");
  await page.keyboard.press("Enter");
  if (!(await isOpen())) bad.push("Enter does not open it");
  await page.keyboard.press("Tab");
  if (!(await page.evaluate(() => !!document.activeElement.closest("#hallMenu"))))
    bad.push("Tab does not go into it");
  await page.keyboard.press("Escape");
  if (await isOpen()) bad.push("Escape leaves it open");
  if (!(await onButton())) bad.push("Escape loses the focus");
  if ((await page.evaluate(stands)) !== "world") bad.push("Escape also left the world");
  check(`${where}: the bar's menu by touch and keyboard`, bad.join("; "));
}

/** the door to a country with a keyboard alone, and back one stage at a time */
async function keyboard(browser) {
  const { page, name } = await open(browser, TRIAL, {
    width: 1280,
    height: 800,
    scheme: "light",
    still: true,
  });
  const where = `${name} keyboard`;
  const at = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return el.id ? `#${el.id}` : el.dataset.co ? `co:${el.dataset.co}` : el.tagName.toLowerCase();
    });
  const tabTo = async (want, most = 80) => {
    for (let i = 0; i < most; i++) {
      if ((await at()) === want) return true;
      await page.keyboard.press("Tab");
    }
    fail(where, `Tab never reaches ${want} (it stands on ${await at()})`);
    return false;
  };
  /** the focus stands there, and there is where the eye can see it */
  const focusOn = async (want, when) => {
    await page
      .waitForFunction(
        (w) => {
          const el = document.activeElement,
            r = el.getBoundingClientRect();
          return (
            el.matches(w === "h2" ? "#panel h2" : w) &&
            el.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2))
          );
        },
        want,
        { timeout: STAGE_MS },
      )
      .then(() => ok(`${where}: ${when}, the focus is on ${want}, in sight`))
      .catch(async () =>
        fail(where, `${when}, the focus is on ${await at()}, not on ${want} in sight`),
      );
  };

  await tabTo("#enter");
  await enter(page, () => page.keyboard.press("Enter"));
  await focusOn("#hallPick", "in the hall");
  // a screen of the hall floor: opened, read, and closed on the button that opened it
  await page.focus("#hallNav [data-v='2']");
  await page.keyboard.press("Enter");
  if (await tabTo("#hallOpen")) {
    await page.keyboard.press("Enter");
    await focusOn("h2", "with the kinds of support open");
    // the same floor on a phone held sideways, whose panel is wider: its bar stands beside it
    await page.setViewportSize({ width: 844, height: 390 });
    await still(page);
    check(`${where}: the floor's bar beside a screen, sideways`, await page.evaluate(floorReport));
    await page.setViewportSize({ width: 768, height: 1024 });
    await still(page);
    check(`${where}: the floor's bar beside a screen, a tablet`, await page.evaluate(floorReport));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.keyboard.press("Escape");
    await focusOn("#hallOpen", "with that screen closed");
  }
  await page.keyboard.press("Shift+Tab");
  await focusOn("#hallPick", "one Tab back");
  await page.keyboard.press("Enter");
  await stage(page, "world");
  await focusOn("h2", "in the world");
  if (await tabTo("co:LK")) {
    await page.keyboard.press("Enter");
    await panelHas(page, "[data-co=LK][aria-pressed=true]");
    await focusOn("[data-co=LK]", "with a country chosen");
  }
  await page.keyboard.press("Shift+Tab");
  await page.focus("#panel h2");
  if (await tabTo("#enterCo")) await page.keyboard.press("Enter");
  await stage(page, "country");
  await focusOn("h2", "in the country");
  // one stage back for each: Escape, then the browser's own Back
  await page.keyboard.press("Escape");
  await stage(page, "world");
  await focusOn("h2", "back in the world");
  await page.waitForTimeout(400); // the browser's own history entry settles
  await page.click("#focusBtn"); // the panels step aside; the hall floor has no such view
  await page.goBack();
  await stage(page, "hall");
  await focusOn("#hallPick", "back in the hall");
  await page.focus("#hallNav [data-v='2']");
  await page.keyboard.press("Enter");
  if (await tabTo("#hallOpen")) {
    await page.keyboard.press("Enter");
    await focusOn("h2", "with a screen opened after the figure view");
  }
  if (!page.url().includes("/hall")) fail(where, "Back left the hall");
  await page.context().close();
}

/** the live hall, by its film: the caption on its own band, then the same bar and the same readable
    night, whether or not the directory answers */
async function live(browser) {
  const { page, name } = await open(browser, "/hall?live=1", {
    width: 390,
    height: 844,
    touch: true,
    scheme: "dark",
    still: true,
  });
  await enter(page, () => page.tap("#film").catch(() => {}));
  await stage(page, "world");
  await panelHas(page, "h2");
  await page.evaluate(() => (window.__hold = true));
  check(`${name} film: nothing under the caption`, await page.evaluate(filmReport));
  await contrast(page, `${name} film`, ["caption"]);
  await page.evaluate(() => (window.__hold = false));
  // Escape ends the film where it stands, and from there it is one stage back
  await page.keyboard.press("Escape");
  if (await page.evaluate(() => document.querySelector(".hall").classList.contains("film")))
    fail(`${name} film`, "Escape does not end it");
  const measure = async (at, need) => {
    // the film walks on its own clock: stopped deeper than the world, its one entry leads back to
    // the hall floor, and the world is one press from there
    for (let i = 0, was; i < 8 && (was = await page.evaluate(stands)) !== at; i++) {
      if (was === "hall") await page.tap("#hallPick");
      else await page.keyboard.press("Escape");
      await page.waitForFunction((w) => document.querySelector(".hall").dataset.stage !== w, was, {
        timeout: STAGE_MS,
      });
    }
    await still(page);
    check(`${name} ${at}: the bar is whole`, await page.evaluate(barReport, true));
    await contrast(page, `${name} ${at}`, need);
  };
  await measure("world", ["header", "title", "text"]);
  await sameEverywhere(page, `${name} world`, "dark");
  await measure("hall", ["header", "button"]);
  await page.context().close();
}

/** the light gate of the donor's own hall, whose chip says the figures are real; and the notice of
    a lost picture, which is the night hall's even there */
async function gate(browser) {
  const { page, name } = await open(browser, "/hall?me=1", {
    width: 390,
    height: 844,
    touch: true,
    scheme: "light",
    still: true,
  });
  const where = `${name.replace("trial", "donor")} gate`;
  await page.waitForSelector(".brand-mark", { timeout: STAGE_MS });
  await contrast(page, where, ["header", "gate"]);
  // the scene is fetched on the first sign of use; its picture is then taken away
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => document.querySelector(".hall").dataset.state === "ready")) break;
    await page.focus(i % 2 ? "#enter" : ".hall-menu-btn");
    await page.waitForTimeout(500);
  }
  await page.evaluate(losePicture);
  await page.waitForSelector(LOST, { timeout: STAGE_MS });
  await contrast(page, `${where}, the picture lost`, ["notice"]);
  await page.context().close();
}

const LOST = ".gl-lost:not([hidden])";
/** the browser takes the picture away: now, or the moment the door begins to open */
const losePicture = (onEntry) => {
  const root = document.querySelector(".hall");
  const lose = () =>
    document
      .getElementById("gl")
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context")
      .loseContext();
  if (!onEntry) return lose();
  new MutationObserver((_, watch) => {
    if (root.dataset.night === undefined) return;
    watch.disconnect();
    lose();
  }).observe(root, { attributes: true });
};
/** the notice has the hall to itself: no Tab reaches a control of the hall it covers, and no
    Escape moves the hall behind it */
async function noticeAlone(page, where) {
  const bad = new Set();
  const look = async (key) => {
    const behind = await page.evaluate(() => {
      const el = document.activeElement;
      const control = el.closest(".hall") && !el.closest(".gl-lost");
      return control ? el.id || el.className || el.tagName : "";
    });
    if (behind) bad.add(`${key} puts the focus on ${behind}, behind it`);
  };
  const was = await page.evaluate(stands);
  if (!(await page.evaluate(() => !!document.activeElement.closest(".gl-lost"))))
    bad.add("the focus is not on it");
  for (const key of ["Tab", "Tab", "Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab", "Shift+Tab"]) {
    await page.keyboard.press(key);
    await look(key);
  }
  await page.keyboard.press("Escape");
  await page
    .waitForFunction((w) => document.querySelector(".hall").dataset.stage !== w, was, {
      timeout: 1500,
    })
    .then(() => bad.add("Escape moves the hall behind it"))
    .catch(() => {});
  await look("Escape");
  check(`${where}: the notice of a lost picture has the hall to itself`, [...bad].join("; "));
}
/** the picture lost on the way in, by the door and by the film: the notice keeps the focus, and
    neither the entry nor the film goes on under it (the entry is 3.8 seconds long) */
async function lost(browser) {
  for (const way of ["#enter", "#film"]) {
    const { page, name } = await open(browser, TRIAL, {
      width: 390,
      height: 844,
      touch: true,
      scheme: "light",
    });
    await page.evaluate(losePicture, true);
    await knock(page, () => page.tap(way).catch(() => {}));
    await page.waitForSelector(LOST, { timeout: STAGE_MS });
    const moved = await page
      .waitForFunction(
        () => {
          const root = document.querySelector(".hall");
          if (root.dataset.stage !== "gate") return `the entry ends in the ${root.dataset.stage}`;
          if (root.classList.contains("film")) return "the film goes on";
          return !document.activeElement.closest(".gl-lost") && "the focus leaves the notice";
        },
        null,
        { timeout: 5000 },
      )
      .then((why) => why.jsonValue())
      .catch(() => "");
    check(`${name}, the picture lost on the way in by ${way}: nothing goes on behind it`, moved);
    if (way === "#enter") await noticeAlone(page, `${name} on the way in`);
    await page.context().close();
  }
}

/** a tablet and the narrowest phone in English, whose words are the longest: the support panel
    keeps its three kinds inside it; the menu does not stay open past its own button; and the
    picture lost there leaves the notice alone */
async function tablet(browser) {
  const { page, name } = await open(browser, `${TRIAL}&c=LK&lang=en`, {
    width: 768,
    height: 1024,
    touch: true,
    scheme: "dark",
    still: true,
  });
  const where = `${name} english`;
  // the hall goes on by itself to the country in its address: the stages on the way are passed
  // too fast to be waited for
  await knock(page, () => page.tap("#enter").catch(() => {}));
  await stage(page, "country");
  await panelHas(page, "#toSupport");
  await page.tap("#toSupport");
  await stage(page, "support");
  await panelHas(page, "[data-kind]");
  for (const [width, height] of [
    [320, 568],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await still(page);
    const kinds = await page.locator("#panel [data-kind]").count();
    check(
      `${where} support at ${width}×${height}: the panel holds its controls`,
      kinds === 3 ? await page.evaluate(panelReport) : `${kinds} kinds of support`,
    );
  }
  await page.tap(".hall-menu-btn");
  await page.waitForSelector(".hall-menu-btn[aria-expanded=true]");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page
    .waitForSelector(".hall-menu-btn[aria-expanded=false]", {
      state: "attached",
      timeout: STAGE_MS,
    })
    .then(() => ok(`${where}: turned wide, the menu closes with its button`))
    .catch(() => fail(where, "turned wide, the menu stays open without its button"));
  await page.evaluate(losePicture);
  await page.waitForSelector(LOST, { timeout: STAGE_MS });
  await noticeAlone(page, `${where} support`);
  await page.context().close();
}

const only = process.env.ONLY?.split(",");
const started = Date.now();
/* each device theme opens the hall itself once on each size, and every stage is then read under
   the other theme too. Three lanes with a browser each: one browser draws all its pages in one
   process, one after the other. */
const lanes = [
  [["phone", (b) => walk(b, { width: 390, height: 844, touch: true, scheme: "light" })]],
  [
    ["desktop", (b) => walk(b, { width: 1280, height: 800, touch: false, scheme: "dark" })],
    ["tablet", tablet],
  ],
  [
    ["keyboard", keyboard],
    ["live", live],
    ["gate", gate],
    ["lost", lost],
  ],
];
await Promise.all(
  lanes.map(async (lane) => {
    const mine = lane.filter(([name]) => !only || only.includes(name));
    if (!mine.length) return;
    const browser = await chromium.launch({
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--ignore-gpu-blocklist",
      ],
    });
    for (const [name, run] of mine) {
      const t = Date.now();
      await run(browser).catch((e) => fail(name, String(e).split("\n").slice(0, 3).join(" ")));
      // a walk that stopped half way leaves no page behind to draw under the next one
      await Promise.all(browser.contexts().map((c) => c.close()));
      console.log(`— ${name}: ${((Date.now() - t) / 1000).toFixed(0)}s`);
    }
    await browser.close();
  }),
);
console.log(`\n${((Date.now() - started) / 1000).toFixed(0)}s`);
if (failures.length) {
  console.error(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log("the hall is readable and usable on every device theme");
