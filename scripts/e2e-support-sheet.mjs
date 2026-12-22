#!/usr/bin/env node
// بطاقة الدعم على الخريطة (/try/support؟c=PK، بيانات التجربة بلا قاعدة): البطاقة داخل الخريطة في
// كلّ مقاس، واسم المكان والإغلاق والفعل تُلمس في أوّل التمرير وآخره، والسحب الأفقيّ لا يبدّل
// المكان ولا المبلغ، و«التالي» يبدّله ويستعيد تركيزه، والتركيز على العنوان بعد الطيران ما لم ينقله
// الزائر. وسبب الرفض يُرى فوق الفعل من أوّل النموذج، والمستوى العامّ لا يُنسب إلى دولة، وعلى تكبير
// 400٪ يبقى الحقل المركَّز ظاهراً كلّه، والبطاقة المطويّة لا يغطّي فعلها اسم المكان مهما طال.
// ومبلغٌ لا يُقبل يُرى خطؤه والفعل ينتظر. و«دعمٌ آخر» يعيد النموذج والتركيز فيه.
// ورأس التجربة لا يفيض ولا يُبتر في أيّ عرض، باللغتين، لزائرٍ ومسجَّل.
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-support-sheet.mjs
//   BASE_URL=http://127.0.0.1:5173 node scripts/e2e-support-sheet.mjs
//
// ملفّ تجربة: مدرجٌ في trial.manifest.json ويُحذف مع التجربة. والصفحات الحقيقية (/support ورأس الموقع)
// في scripts/e2e-real-pages.mjs، وتبقى بعده.
import { baseUrl } from "./build-output.mjs";
import { createRequire } from "node:module";
import { settle, startWatchdog } from "./e2e-guard.mjs";
import {
  AMOUNT,
  CARD,
  failer,
  failures,
  focused,
  header,
  lanes,
  open,
  SCROLL,
  seen,
  state,
  still,
} from "./e2e-real-pages.mjs";

startWatchdog("e2e-support-sheet", 4);

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = baseUrl();

/** the English run also asks for reduced motion: no flight there, and the same promises */
const RUNS = [
  { lang: "ar", width: 1366, height: 768, more: true },
  { lang: "ar", width: 1440, height: 900 },
  { lang: "ar", width: 1280, height: 800 },
  { lang: "ar", width: 390, height: 844 },
  { lang: "ar", width: 360, height: 640 },
  { lang: "en", width: 1366, height: 768, still: true },
];
const NAMES = {
  ar: { PK: "باكستان", EG: "مصر", next: "التالي", list: "قائمة", general: "بتقدير الندوة" },
  en: { PK: "Pakistan", EG: "Egypt", next: "Next", list: "List", general: "at WAMY's discretion" },
};
const ACT = `${CARD} [data-try-confirm]`;
const DRAG = 160;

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

/** how much of the place's name the act covers (px); the name may take three lines */
const nameUnderAct = (page) =>
  page.evaluate((card) => {
    const name = document.querySelector(`${card} h2`).getBoundingClientRect();
    const act = document.querySelector(`${card} [data-sheet-cta]`).getBoundingClientRect();
    return Math.max(0, Math.round(name.bottom - act.top));
  }, CARD);

const scrollTo = (page, where) =>
  page.evaluate(
    ([sel, end]) => {
      const s = document.querySelector(sel);
      s.scrollTo({ top: end ? s.scrollHeight : 0, behavior: "instant" });
    },
    [SCROLL, where === "end"],
  );

/**
 * the trial never refuses, so a refusal is written where the real sheet writes it: a direct child
 * of the form, after the act or before it. True when it can be seen without scrolling to it.
 */
const refusalSeen = (page, slot) =>
  page.evaluate(
    ([card, at]) => {
      const body = document.querySelector(`${card} [data-sheet-body]`);
      const p = document.createElement("p");
      p.setAttribute("role", "alert");
      p.textContent = "e2e";
      if (at === "after") body.append(p);
      else body.insertBefore(p, body.querySelector("[data-sheet-cta]"));
      const r = p.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      const act = body.querySelector("[data-sheet-cta]").getBoundingClientRect();
      p.remove();
      return hit === p && r.bottom <= act.top + 1.5;
    },
    [CARD, slot],
  );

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

/** the card of `co`, settled, with the whole map section scrolled to its end */
async function openCard(page, co, name) {
  await page.goto(`${BASE}/try/support?c=${co}`, { waitUntil: "load" });
  await settle(page);
  await page.locator(`${CARD} h2`, { hasText: name }).waitFor({ state: "visible" });
  await page.locator(ACT).waitFor({ state: "attached" });
  await page
    .locator(CARD)
    .evaluate((el) => el.closest("section").scrollIntoView({ block: "end", behavior: "instant" }));
  await still(page);
}

async function run(browser, { lang, width, height, still: calm, more }) {
  const where = `${lang} ${width}x${height}`;
  const n = NAMES[lang];
  const phone = width < 768;
  const before = failures.length;
  const fail = failer(where);
  const { ctx, page } = await open(browser, { lang, width, height, calm });
  const cardFor = (name) =>
    page.locator(`${CARD} h2`, { hasText: name }).waitFor({ state: "visible", timeout: 15_000 });
  try {
    await openCard(page, "PK", n.PK);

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
      for (const slot of ["before", "after"])
        if (!(await refusalSeen(page, slot)))
          fail(`at the ${end} of the scroll, a refusal ${slot} the act is not seen above it`);
    }

    // the level WAMY spends at its discretion is not said to go to the country on the map
    if (!phone) {
      const level = (l) => page.locator(`${CARD} [data-level="${l}"]`).click();
      await level("wamy_general");
      const act = await page.locator(ACT).innerText();
      if (!act.includes(n.general) || act.includes(n.PK)) fail(`the general act says «${act}»`);
      if (await page.locator(`${CARD} [data-try-reach]`).count())
        fail("the general support is still shown joining the country's fund");
      await level("country");
      await scrollTo(page, "top");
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
    // the browser's own steppers sat at the field's end: a press held there changed the amount
    for (const x of [field.x + 18, field.x + field.width - 18]) {
      await page.mouse.move(x, at.y + 6);
      await page.mouse.down();
      await page.waitForTimeout(700);
      await page.mouse.up();
    }
    await unchanged("a press held at either end of the amount");
    await touchDrag(page, ctx, phone, at);
    await unchanged("a touch drag over the amount");
    const name = await page.locator(`${CARD} h2`).boundingBox();
    await page.mouse.move(name.x + name.width / 2, name.y + name.height / 2);
    await page.mouse.down();
    await page.mouse.move(name.x + name.width / 2 - DRAG, name.y + name.height / 2, { steps: 8 });
    await page.mouse.up();
    await unchanged("a mouse drag over the name");

    // an amount the form does not take, where the card is shortest: its error is seen, and the act
    // waits for the field
    if (phone || height < 800) {
      await page.locator(AMOUNT).fill("5000000");
      const error = page.locator(`${CARD} fieldset [role=alert]`);
      await error.waitFor({ state: "visible" });
      if (!(await seen(error))) fail("the amount's error is covered");
      if (await page.locator(ACT).isEnabled()) fail("the act runs for another amount than typed");
      await page.locator(AMOUNT).fill("175");
      if (!(await page.locator(ACT).isEnabled())) fail("the act still waits once corrected");
    }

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
      const under = await nameUnderAct(page);
      if (under > 0) fail(`folded, the act covers ${under}px of the name`);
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

    // 8 · whoever moves on during the flight keeps the focus: the card does not pull it back
    if (more) {
      const list = page.getByRole("button", { name: n.list }).first();
      await page.getByRole("button", { name: n.next, exact: true }).click();
      await page.waitForFunction((sel) => !document.querySelector(sel), CARD);
      await list.click();
      const at = await focused(page);
      await page.locator(ACT).waitFor({ state: "attached" });
      await still(page);
      if ((await focused(page)) !== at)
        fail(`the landing moved the focus from ${at} to ${await focused(page)}`);
    }
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

/** 1280x1024 at 400%: the head and the act leave the focused field all of its height */
async function zoomed(browser) {
  const where = "ar 320x256";
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang: "ar", width: 320, height: 256, calm: true });
  try {
    await openCard(page, "PK", NAMES.ar.PK);
    await page.locator(AMOUNT).focus();
    await still(page);
    const seen = await page.locator(AMOUNT).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const x = r.x + r.width / 2;
      return [r.top + 1.5, r.top + r.height / 2, r.bottom - 1.5].map(
        (y) => document.elementFromPoint(x, y) === el,
      );
    });
    if (seen.includes(false))
      fail(`the focused amount is partly hidden (top, middle, bottom seen: ${seen.join(", ")})`);
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}, zoomed`);
}

/** the longest name on the narrowest phone: three lines of name and three of act, folded */
async function longName(browser) {
  const where = "en 360x640 Central African Republic";
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang: "en", width: 360, height: 640, calm: true });
  try {
    await openCard(page, "CF", "Central African Republic");
    await page.locator(`${CARD} > button[aria-expanded]`).click();
    await still(page);
    const under = await nameUnderAct(page);
    if (under > 0) fail(`folded, the act covers ${under}px of the name`);
    // what the act answers is inside the sheet: pressing it unfolds the sheet
    await page.locator(ACT).click();
    await page.locator(`${CARD} [data-try-done]`).waitFor({ state: "visible" });
    if (await page.locator(`${CARD}[data-collapsed]`).count())
      fail("the act was pressed on the folded sheet and its answer stayed folded");
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

/** «support again» leaves with the thanks: the form comes back with the keyboard's focus in it */
async function again(browser) {
  const where = "en 768x1024, support again";
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang: "en", width: 768, height: 1024, calm: true });
  try {
    await openCard(page, "PK", NAMES.en.PK);
    await page.locator(ACT).focus();
    await page.keyboard.press("Enter");
    const more = page.locator(`${CARD} [data-again]`);
    await more.waitFor({ state: "visible" });
    await more.focus();
    await page.keyboard.press("Enter");
    await page.locator(ACT).waitFor({ state: "attached" });
    if (!(await page.evaluate((sel) => !!document.activeElement?.closest(sel), CARD)))
      fail(`the focus is on ${await focused(page)}`);
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

const browser = await chromium.launch();
await lanes([
  ...RUNS.map((r) => () => run(browser, r)),
  ...[zoomed, longName, again].map((f) => () => f(browser)),
  ...["ar", "en"].flatMap((lang) =>
    [false, true].map((signedIn) => () => {
      const ready = '[data-try-real="continue"]';
      return header(browser, { lang, signedIn, path: "/try", ready });
    }),
  ),
]);
await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nthe support card holds on every size");
