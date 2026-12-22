#!/usr/bin/env node
// قاعة الأثر كما يراها الزائر فعلاً: المشهد الحقيقي برسمٍ برمجي (SwiftShader)، لا غلافه وحده.
// يفشل على: خطأ صفحة؛ تباين نصّ دون 4.5 (3 للكبير) مقيسٍ على بكسلات اللقطة لا على متغيّرات CSS؛
// فرق لونٍ بين جهازٍ فاتح وداكن بعد الدخول؛ رأسٍ منضغط أو مغطٍّ لشريط الزمن؛ اسم دولةٍ تفتح لمسته
// دولةً أخرى؛ وطريق لوحة المفاتيح وحدها من الباب إلى دولةٍ والعودة خطوةً خطوة.
//
//   npm run build && (node scripts/serve-worker.mjs &) && node scripts/e2e-hall-scene.mjs
//   BASE_URL=http://127.0.0.1:5173 node scripts/e2e-hall-scene.mjs
//   ONLY=phone,desktop,keyboard,live node scripts/e2e-hall-scene.mjs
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
    if (!node.data.trim() || el.closest("style, #gate, option, .sr-only, .skip, .hall-skip"))
      continue;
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
  ".hall #legend, .hall #hint, .hall .lbl:not(.off) { pointer-events: auto !important }";
const BARE =
  ".hall, .hall * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; transition: none !important }";

/** the text's contrast against the pixels painted behind it: the same picture without its words.
    One pixel in ten may be worse (an edge, a dot of light), a word on a wrong ground never is. */
async function contrast(page, where, need) {
  await withSheet(page, TOUCH, true);
  const before = await page.evaluate(texts);
  await withSheet(page, BARE, true);
  const img = pixels(await page.screenshot());
  await withSheet(page, BARE, false);
  // a word that moved meanwhile was not over the pixels read for it
  const after = new Set((await page.evaluate(texts)).map((t) => t.text + t.rects));
  const list = before.filter((t) => after.has(t.text + t.rects));
  await withSheet(page, TOUCH, false);
  let worst = Infinity;
  const bad = [];
  for (const t of list) {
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
    const ratio = seen[Math.floor(seen.length / 10)];
    worst = Math.min(worst, ratio);
    if (ratio < (t.large ? 3 : 4.5)) bad.push(`${t.part} «${t.text}» ${ratio.toFixed(2)}`);
  }
  const parts = new Set(list.map((t) => t.part));
  const missing = need.filter((p) => !parts.has(p));
  if (missing.length) bad.push(`nothing measured for: ${missing.join(", ")}`);
  check(
    `${where}: ${list.length} texts readable (worst ${worst.toFixed(2)})`,
    bad.length && bad.slice(0, 8).join(" | "),
  );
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
/** the system's scheme and the site's stored choice, each way: not one colour may move */
async function sameEverywhere(page, where, opened) {
  let bad = [];
  // a part the scene is moving at this very moment is read again
  for (let i = 0; i < 3; i++) {
    const stored = await page.evaluate(readStyles, true);
    await page.emulateMedia({ colorScheme: opened === "light" ? "dark" : "light" });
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

/* ── the bar and the time rail ───────────────────────────────────────────────────────────── */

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
const railReport = () => {
  const bad = [];
  const top = (el, x, y) => {
    const at = document.elementFromPoint(x, y);
    return at === el || el.contains(at) ? null : at?.id || at?.className || "nothing";
  };
  for (const id of ["tlRange", "tlPlay"]) {
    const el = document.getElementById(id),
      r = el.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 90) bad.push(`${id} is ${r.width | 0}×${r.height | 0}`);
    for (const k of [0.04, 0.5, 0.96]) {
      const over = top(el, r.left + r.width * k, r.top + r.height / 2);
      if (over) bad.push(`${id} is under ${over} at ${k * 100}%`);
    }
  }
  return bad.join("; ");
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
/** the picture stands: the names, the panel and the bar are where they were a moment ago */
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
  for (const until = Date.now() + 12_000; Date.now() < until && same < 2;) {
    const now = await page.evaluate(places);
    same = now === was ? same + 1 : 0;
    was = now;
    if (same < 2) await page.waitForTimeout(180);
  }
}
/** a press on the gate, again until the page has taken it (before hydration it is lost) */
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
  const taken = () =>
    document.getElementById("enter").getAttribute("aria-busy") === "true" ||
    document.querySelector(".hall").dataset.night !== undefined;
  for (let i = 0; i < 40 && !(await page.evaluate(taken)); i++) {
    await press();
    await page.waitForTimeout(250);
  }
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
const chosen = () =>
  document.querySelector("#panel [data-co][aria-pressed=true]")?.textContent.trim() ?? "";
/** touches `count` names, each once the globe has come to rest after the one before it */
async function touchNames(page, where, press, count) {
  const done = new Set(),
    bad = [];
  while (done.size < count) {
    await still(page);
    const list = await page.evaluate(names, ".lbl.g");
    const ghosts = list.filter((n) => n.ghost);
    if (ghosts.length) bad.push(`${ghosts.length} unseen names take the touch`);
    const n = list.find((n) => n.up && !done.has(n.text));
    if (!n) {
      bad.push(`only ${done.size} names to touch`);
      break;
    }
    done.add(n.text);
    await press(n.x, n.y);
    await page
      .waitForFunction(
        (t) =>
          document.querySelector("#panel [data-co][aria-pressed=true]")?.textContent.trim() === t,
        n.text,
        { timeout: 4000 },
      )
      .catch(async () => bad.push(`«${n.text}» opened «${await page.evaluate(chosen)}»`));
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
  };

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

  await use("#panel [data-co=LK]");
  await use("#enterCo");
  await stage(page, "country");
  await panelHas(page, "ul.cities");
  await measure("country", ["title", "text", "legend", "timeline"]);
  check(`${name} country: the year can be touched`, await page.evaluate(railReport));
  if (touch) {
    for (const [w, h] of [
      [320, 568],
      [360, 740],
      [412, 915],
      [430, 932],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await still(page);
      const bad = [await page.evaluate(barReport, true), await page.evaluate(railReport)];
      check(
        `${name} country at ${w}: the bar is whole, the year can be touched`,
        bad.filter(Boolean).join("; "),
      );
    }
    await page.setViewportSize({ width, height });
  } else {
    // inside a country too: a region's name opens that region
    const other = (await page.evaluate(names, ".lbl.city")).find(
      (n) => n.up && !n.text.startsWith("كولومبو"),
    );
    if (!other) fail(`${name} country`, "no second region's name to touch");
    else {
      await press(other.x, other.y);
      const region = other.text.split("·")[0].trim();
      await page
        .waitForFunction((t) => document.querySelector("#legend").textContent.includes(t), region, {
          timeout: 5000,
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

/** the bar's one menu: by touch, by keyboard, closed by Escape (alone) and by a press outside */
async function menu(page, name) {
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
  await contrast(page, `${name} the menu`, ["header"]);
  await page.touchscreen.tap(200, 300);
  if (await isOpen()) bad.push("a press outside leaves it open");
  await page.focus(".hall-menu-btn");
  await page.keyboard.press("Enter");
  if (!(await isOpen())) bad.push("Enter does not open it");
  await page.keyboard.press("Tab");
  if (!(await page.evaluate(() => !!document.activeElement.closest("#hallMenu"))))
    bad.push("Tab does not go into it");
  await page.keyboard.press("Escape");
  if (await isOpen()) bad.push("Escape leaves it open");
  if (!(await page.evaluate(() => document.activeElement.matches(".hall-menu-btn"))))
    bad.push("Escape loses the focus");
  if ((await page.evaluate(() => document.querySelector(".hall").dataset.stage)) !== "world")
    bad.push("Escape also left the world");
  check(`${name}: the bar's menu by touch and keyboard`, bad.join("; "));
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
  const stands = async (want, when) => {
    await page
      .waitForFunction(
        (w) =>
          w === "h2"
            ? document.activeElement.matches("#panel h2")
            : document.activeElement.matches(w),
        want,
        { timeout: 8000 },
      )
      .then(() => ok(`${where}: ${when}, the focus is on ${want}`))
      .catch(async () => fail(where, `${when}, the focus is on ${await at()}, not ${want}`));
  };

  await tabTo("#enter");
  await enter(page, () => page.keyboard.press("Enter"));
  await stands("#hallPick", "in the hall");
  // a screen of the hall floor: opened, read, and closed on the button that opened it
  await page.focus("#hallNav [data-v='2']");
  await page.keyboard.press("Enter");
  if (await tabTo("#hallOpen")) {
    await page.keyboard.press("Enter");
    await stands("h2", "with the kinds of support open");
    await page.keyboard.press("Escape");
    await stands("#hallOpen", "with that screen closed");
  }
  await page.keyboard.press("Shift+Tab");
  await stands("#hallPick", "one Tab back");
  await page.keyboard.press("Enter");
  await stage(page, "world");
  await stands("h2", "in the world");
  if (await tabTo("co:LK")) {
    await page.keyboard.press("Enter");
    await panelHas(page, "[data-co=LK][aria-pressed=true]");
    await stands("[data-co=LK]", "with a country chosen");
  }
  await page.keyboard.press("Shift+Tab");
  await page.focus("#panel h2");
  if (await tabTo("#enterCo")) await page.keyboard.press("Enter");
  await stage(page, "country");
  await stands("h2", "in the country");
  // one stage back for each: Escape, then the browser's own Back
  await page.keyboard.press("Escape");
  await stage(page, "world");
  await stands("h2", "back in the world");
  await page.waitForTimeout(400); // the browser's own history entry settles
  await page.goBack();
  await stage(page, "hall");
  await stands("#hallPick", "back in the hall");
  if (!page.url().includes("/hall")) fail(where, "Back left the hall");
  await page.context().close();
}

/** the live hall: the same bar and the same readable night, whether or not the directory answers */
async function live(browser) {
  const { page, name } = await open(browser, "/hall?live=1", {
    width: 390,
    height: 844,
    touch: true,
    scheme: "dark",
    still: true,
  });
  await enter(page, () => page.tap("#enter").catch(() => {}));
  await still(page);
  check(`${name} hall: the bar is whole`, await page.evaluate(barReport, true));
  await contrast(page, `${name} hall`, ["header", "button"]);
  await page.tap("#hallPick");
  await stage(page, "world");
  await panelHas(page, "h2");
  await still(page);
  check(`${name} world: the bar is whole`, await page.evaluate(barReport, true));
  await contrast(page, `${name} world`, ["header", "title", "text"]);
  await sameEverywhere(page, `${name} world`, "dark");
  await page.context().close();
}

const browser = await chromium.launch({
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
const only = process.env.ONLY?.split(",");
const started = Date.now();
/* each device theme opens the hall itself once on each size, and every stage is then read under
   the other theme too; two lanes, so four cores draw two halls */
const lanes = [
  [
    ["phone", () => walk(browser, { width: 390, height: 844, touch: true, scheme: "light" })],
    ["live", () => live(browser)],
  ],
  [
    ["desktop", () => walk(browser, { width: 1280, height: 800, touch: false, scheme: "dark" })],
    ["keyboard", () => keyboard(browser)],
  ],
];
await Promise.all(
  lanes.map(async (lane) => {
    for (const [name, run] of lane) {
      if (only && !only.includes(name)) continue;
      const t = Date.now();
      await run().catch((e) => fail(name, String(e).split("\n").slice(0, 3).join(" ")));
      console.log(`— ${name}: ${((Date.now() - t) / 1000).toFixed(0)}s`);
    }
  }),
);
await browser.close();
console.log(`\n${((Date.now() - started) / 1000).toFixed(0)}s`);
if (failures.length) {
  console.error(`${failures.length} failure(s)`);
  process.exit(1);
}
console.log("the hall is readable and usable on every device theme");
