#!/usr/bin/env node
// بطاقة الدعم على الخريطة (/try/support؟c=PK، بيانات التجربة بلا قاعدة): البطاقة داخل الخريطة في
// كلّ مقاس، واسم المكان والإغلاق والفعل تُلمس في أوّل التمرير وآخره، والسحب الأفقيّ لا يبدّل
// المكان ولا المبلغ، و«التالي» يبدّله ويستعيد تركيزه، والتركيز على العنوان بعد الطيران.
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-support-sheet.mjs
//   BASE_URL=http://127.0.0.1:5173 node scripts/e2e-support-sheet.mjs
//
// ملفّ تجربة: مدرجٌ في trial.manifest.json ويُحذف مع التجربة.
import { baseUrl } from "./build-output.mjs";
import { createRequire } from "node:module";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-support-sheet", 4);

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = baseUrl();

/** the English run also asks for reduced motion: no flight there, and the same promises */
const RUNS = [
  { lang: "ar", width: 1366, height: 768 },
  { lang: "ar", width: 1440, height: 900 },
  { lang: "ar", width: 1280, height: 800 },
  { lang: "ar", width: 390, height: 844 },
  { lang: "ar", width: 360, height: 640 },
  { lang: "en", width: 1366, height: 768, still: true },
];
const NAMES = {
  ar: { PK: "باكستان", EG: "مصر", next: "التالي" },
  en: { PK: "Pakistan", EG: "Egypt", next: "Next" },
};
const CARD = "aside.map-card";
const AMOUNT = `${CARD} input[type=number]`;
const ACT = `${CARD} [data-try-confirm]`;
const SCROLL = `${CARD} [data-sheet-scroll]`;
const DRAG = 160;

const failures = [];

/** the card stands still: its entrance and any smooth scroll of the page are over */
const still = (page) =>
  page.evaluate(async (sel) => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    let last = "";
    for (let same = 0, n = 0; same < 6 && n < 240; n++) {
      await frame();
      const r = document.querySelector(sel)?.getBoundingClientRect();
      const now = r ? `${r.x},${r.y},${r.height}` : "";
      same = now && now === last ? same + 1 : 0;
      last = now;
    }
  }, CARD);

/** what the visitor would lose without noticing: the place, the amount, the link, the card itself */
const state = (page) =>
  page.evaluate(
    ([card, amount]) => ({
      place: document.querySelector(`${card} h2`)?.textContent?.trim() ?? null,
      amount: document.querySelector(amount)?.value ?? null,
      url: location.href,
      sameCard: document.querySelector(card)?.hasAttribute("data-e2e-same") ?? false,
    }),
    [CARD, AMOUNT],
  );

/** the elements a pointer cannot reach at their own centre (covered, clipped or off screen) */
const unreachable = (page) =>
  page.evaluate(
    ([card, act]) => {
      const title = document.querySelector(`${card} h2`);
      const buttons = title?.parentElement?.nextElementSibling?.querySelectorAll("button");
      const close = buttons?.[buttons.length - 1];
      return Object.entries({ "place name": title, close, act: document.querySelector(act) })
        .map(([name, el]) => {
          if (!el) return `${name} (absent)`;
          const r = el.getBoundingClientRect();
          const [x, y] = [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
          const hit = document.elementFromPoint(x, y);
          if (hit && (el === hit || el.contains(hit))) return null;
          return `${name} (at ${x},${y} of ${innerWidth}x${innerHeight}: ${hit?.tagName ?? "off screen"})`;
        })
        .filter(Boolean);
    },
    [CARD, ACT],
  );

const scrollTo = (page, where) =>
  page.evaluate(
    ([sel, end]) => {
      const s = document.querySelector(sel);
      s.scrollTo({ top: end ? s.scrollHeight : 0, behavior: "instant" });
    },
    [SCROLL, where === "end"],
  );

const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return `${el?.tagName}:${el?.getAttribute("aria-label") ?? el?.textContent?.trim().slice(0, 40)}`;
  });

/** a finger over the amount field: real touches on the phone runs, the same pointer events elsewhere */
async function touchDrag(page, ctx, phone, at) {
  if (phone) {
    const cdp = await ctx.newCDPSession(page);
    const send = (type, x) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y: at.y }],
      });
    await send("touchStart", at.x);
    for (let i = 1; i <= 8; i++) await send("touchMove", at.x - (DRAG * i) / 8);
    await send("touchEnd");
    await cdp.detach();
    return;
  }
  await page.locator(AMOUNT).evaluate(
    (el, [x, y, by]) => {
      for (const [type, dx] of [
        ["pointerdown", 0],
        ["pointermove", -by / 2],
        ["pointermove", -by],
        ["pointerup", -by],
      ])
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId: 7,
            pointerType: "touch",
            clientX: x + dx,
            clientY: y,
          }),
        );
    },
    [at.x, at.y, DRAG],
  );
}

async function run(browser, { lang, width, height, still: calm }) {
  const where = `${lang} ${width}x${height}`;
  const n = NAMES[lang];
  const phone = width < 768;
  const before = failures.length;
  const fail = (what) => {
    failures.push(`${where}: ${what}`);
    console.error(`✗ ${where}: ${what}`);
  };
  const ctx = await browser.newContext({
    viewport: { width, height },
    locale: lang,
    hasTouch: phone,
    isMobile: phone,
    reducedMotion: calm ? "reduce" : "no-preference",
  });
  await ctx.addCookies([{ name: "kh_lang", value: lang, url: BASE }]);
  const page = withTimeouts(await ctx.newPage());
  const cardFor = (name) =>
    page.locator(`${CARD} h2`, { hasText: name }).waitFor({ state: "visible", timeout: 15_000 });
  try {
    await page.goto(`${BASE}/try/support?c=PK`, { waitUntil: "load" });
    await settle(page);
    await cardFor(n.PK);
    await page.locator(ACT).waitFor({ state: "visible" });
    await page
      .locator(CARD)
      .evaluate((el) =>
        el.closest("section").scrollIntoView({ block: "end", behavior: "instant" }),
      );
    await still(page);

    // 1 · the card stays inside the map, under its path on a computer
    const box = await page.locator(CARD).evaluate((el) => {
      const r = (x) => x.getBoundingClientRect();
      const map = el.closest("section");
      const scroll = el.querySelector("[data-sheet-scroll]");
      const act = el.querySelector("[data-sheet-cta]");
      if (!scroll || !act) return null;
      const [c, m, p, s, a] = [el, map, map.querySelector("nav"), scroll, act].map(r);
      return {
        above: m.top - c.top,
        below: c.bottom - m.bottom,
        overPath: p.bottom - c.top,
        ofScreen: c.height / window.innerHeight,
        room: (a.top - s.top) / c.height,
        sideways: scroll.scrollWidth - scroll.clientWidth,
      };
    });
    if (!box) throw new Error("the card has no inner scroll, or no act of its own");
    if (box.above > 0.5 || box.below > 0.5)
      fail(`the card leaves the map (above ${box.above}px, below ${box.below}px)`);
    if (!phone && box.overPath > 0.5) fail(`the card covers the map's path by ${box.overPath}px`);
    if (phone && box.ofScreen < 0.75)
      fail(`the sheet opens at ${Math.round(box.ofScreen * 100)}% of the screen`);
    if (box.room < 0.45)
      fail(`the form between the name and the act has ${Math.round(box.room * 100)}% of the card`);
    if (box.sideways > 0) fail(`the card scrolls sideways by ${box.sideways}px`);

    // 2 · name, close and act are reachable at both ends of the inner scroll
    for (const end of ["top", "end"]) {
      await scrollTo(page, end);
      const lost = await unreachable(page);
      if (lost.length) fail(`at the ${end} of the scroll, not reachable: ${lost.join(", ")}`);
    }

    // 3 · a horizontal drag changes nothing, and in the field it selects the number
    await page.locator(AMOUNT).fill("175");
    if (!/175/.test(await page.locator(ACT).innerText())) fail("the act does not show the amount");
    if (!(await page.locator(ACT).innerText()).includes(n.PK)) fail("the act names no place");
    await page.locator(CARD).evaluate((el) => el.setAttribute("data-e2e-same", ""));
    await page
      .locator(AMOUNT)
      .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await still(page);
    const kept = await state(page);
    const unchanged = async (what) => {
      await page.waitForTimeout(250);
      const now = await state(page);
      for (const k of Object.keys(kept))
        if (now[k] !== kept[k]) fail(`${what} changed ${k}: ${kept[k]} → ${now[k]}`);
    };
    const field = await page.locator(AMOUNT).boundingBox();
    const at = { x: field.x + field.width - 8, y: field.y + field.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x - DRAG, at.y, { steps: 8 });
    await page.mouse.up();
    await unchanged("a mouse drag over the amount");
    await page.keyboard.type("60");
    const typed = (await state(page)).amount;
    if (typed !== "60") fail(`the drag did not select the amount: typing 60 gave ${typed}`);
    await page.locator(AMOUNT).fill("175");
    await touchDrag(page, ctx, phone, at);
    await unchanged("a touch drag over the amount");
    const name = await page.locator(`${CARD} h2`).boundingBox();
    await page.mouse.move(name.x + name.width / 2, name.y + name.height / 2);
    await page.mouse.down();
    await page.mouse.move(name.x + name.width / 2 - DRAG, name.y + name.height / 2, { steps: 8 });
    await page.mouse.up();
    await unchanged("a mouse drag over the name");

    // 4 · the browser's own bar showing or hiding resizes the map: the form stays as typed
    if (phone) {
      for (const h of [height - 56, height]) {
        await page.setViewportSize({ width, height: h });
        await still(page);
        await unchanged("a change of the screen's height");
      }

      // 5 · folding keeps the name and the act, and shows the map
      const handle = page.locator(`${CARD} > button[aria-expanded]`);
      await handle.click();
      await still(page);
      const folded = await page.locator(CARD).evaluate((el) => {
        const map = el.closest("section").getBoundingClientRect();
        return el.getBoundingClientRect().height / map.height;
      });
      if (folded > 0.45) fail(`the folded sheet still covers ${Math.round(folded * 100)}%`);
      const lost = await unreachable(page);
      if (lost.length) fail(`folded, not reachable: ${lost.join(", ")}`);
      await handle.click();
      await still(page);
      await unchanged("folding and opening");
    }

    // 6 · «next» does change the place, and the focus returns to it
    await page.getByRole("button", { name: n.next, exact: true }).click();
    await page.waitForFunction(
      ([sel, was]) => {
        const h = document.querySelector(`${sel} h2`)?.textContent?.trim();
        return h && h !== was;
      },
      [CARD, kept.place],
      { timeout: 15_000 },
    );
    if (!(await focused(page)).endsWith(`:${n.next}`))
      fail(`after «next» the focus is on ${await focused(page)}`);

    // 7 · a place chosen by its name: the card comes into view and its name takes the focus
    await page.locator('[data-jump="EG"]').click();
    await cardFor(n.EG);
    await page.locator(ACT).waitFor({ state: "visible" });
    await still(page);
    if ((await focused(page)) !== `H2:${n.EG}`)
      fail(`after the flight the focus is on ${await focused(page)}`);
    const lost = await unreachable(page);
    if (lost.length) fail(`after choosing by name, out of view: ${lost.join(", ")}`);
    if (!(await page.locator(ACT).innerText()).includes(n.EG))
      fail("the act does not name the new place");
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

const browser = await chromium.launch();
for (const r of RUNS) await run(browser, r);
await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nthe support card holds on every size");
