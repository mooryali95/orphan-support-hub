#!/usr/bin/env node
// بطاقة الدعم على الخريطة (/try/support؟c=PK، بيانات التجربة بلا قاعدة): البطاقة داخل الخريطة في
// كلّ مقاس، واسم المكان والإغلاق والفعل تُلمس في أوّل التمرير وآخره، والسحب الأفقيّ لا يبدّل
// المكان ولا المبلغ، و«التالي» يبدّله ويستعيد تركيزه، والتركيز على العنوان بعد الطيران ما لم ينقله
// الزائر. وسبب الرفض يُرى فوق الفعل من أوّل النموذج، والمستوى العامّ لا يُنسب إلى دولة، وعلى تكبير
// 400٪ يبقى الحقل المركَّز ظاهراً كلّه، والبطاقة المطويّة لا يغطّي فعلها اسم المكان مهما طال.
// ومبلغٌ لا يُقبل يُرى خطؤه والفعل ينتظر.
// وعلى اللوح بالإنجليزية: مبدّل القاعة لا يغطّي مسار الخريطة، والرفض بلغة الزائر، ومكاتب تعذّرت
// قراءتها لا يُقال إنّها معدومة، وتركيز لوحة المفاتيح يبقى في البطاقة بعد كلّ فعل.
// ورأس الموقع والتجربة لا يفيض ولا يُبتر في أيّ عرض، باللغتين، لزائرٍ ومسجَّل.
// وصفحة /support الحقيقية بدوالّ خادمٍ مقلَّدة في المتصفّح (بلا قاعدة ولا دفع): زائرٌ بلا طريق
// دفع، وEscape في نافذة الدخول، ودولةٌ لم يُفتح تحصيلها، ونوعٌ مجهول في الرابط، وثبات لوحة الدفع.
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-support-sheet.mjs
//   BASE_URL=http://127.0.0.1:5173 node scripts/e2e-support-sheet.mjs
//
// ملفّ تجربة: مدرجٌ في trial.manifest.json ويُحذف مع التجربة.
import { baseUrl } from "./build-output.mjs";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { sessionStorageKey } from "./role-accounts.mjs";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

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
const CARD = "aside.map-card";
const AMOUNT = `${CARD} input[type=number]`;
const ACT = `${CARD} [data-try-confirm]`;
const SCROLL = `${CARD} [data-sheet-scroll]`;
const DRAG = 160;

const failures = [];
const failer = (where) => (what) => {
  failures.push(`${where}: ${what}`);
  console.error(`✗ ${where}: ${what}`);
};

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

async function open(browser, { lang, width, height, calm }) {
  const phone = width < 768;
  const ctx = await browser.newContext({
    viewport: { width, height },
    locale: lang,
    hasTouch: phone,
    isMobile: phone,
    reducedMotion: calm ? "reduce" : "no-preference",
  });
  await ctx.addCookies([{ name: "kh_lang", value: lang, url: BASE }]);
  return { ctx, page: withTimeouts(await ctx.newPage()) };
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

/** what is under the pointer at the element's own centre: itself, or something over it */
const seen = (locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return hit !== null && (el === hit || el.contains(hit));
  });

/** the real page's server functions, answered here: no database and no provider is ever asked */
const NO_ROUTES = { country: null, source: "default", version: null, scope: "DEFAULT" };
const answers = {
  countries: ["PK", "CF"].map((country) => ({
    country,
    total: 40,
    sponsored: 10,
    small: false,
    gap: 2000,
    currency: "USD",
    delivered: 5,
    regions: [],
  })),
  catalog: {
    countries: [
      { code: "PK", name: "PK", payable: true },
      { code: "CF", name: "CF", payable: false },
    ],
    regions: [],
    groups: [],
    institutions: [],
  },
};
const CARD_ROUTE = { provider: "creem", method: "card", label_ar: "بطاقة", label_en: "Card" };

/** a guest on the real page: what every visitor meets until payment routes are published */
async function real(browser) {
  const where = "ar 390x844 /support";
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang: "ar", width: 390, height: 844, calm: true });
  let featured = [];
  // while this is set, the methods' answer is held until the check has looked at the form
  let held = null;
  await page.route("**/_serverFn/**", async (r) => {
    const url = decodeURIComponent(r.request().url());
    const json = (result) => r.fulfill({ json: { result, context: {} } });
    if (url.includes('"recurring"')) {
      await held;
      const currencies = featured.length ? ["USD"] : [];
      return json({ ...NO_ROUTES, featured, others: [], currencies, suggestedCurrency: null });
    }
    if (!url.includes("payload=")) return json({ ok: true, available: true, ...answers });
    return r.continue();
  });
  const note = page.locator(`${CARD} [data-act-note]`);
  const act = page.locator(`${CARD} [data-sheet-cta] > button`);
  const visit = async (query) => {
    await page.goto(`${BASE}/support?${query}`, { waitUntil: "load" });
    await act.waitFor({ state: "attached" });
    await still(page);
  };
  const promise = async (what) => {
    const said = await page.locator(`${CARD} [data-sheet-body]`).innerText();
    if (/يُحصَّل|رسالة إيصال/.test(said)) fail(`${what}: the card promises a charge or a receipt`);
  };
  try {
    // an unknown kind in the address is dropped, and the page stands
    await visit("c=PK&kind=monthly");
    await note.waitFor({ state: "visible" });
    if (!(await seen(note))) fail("with no route, the reason above the act is covered");
    if (!(await act.isEnabled()) || !(await act.getAttribute("data-guest-pledge")))
      fail(`with no route, the act is «${await act.innerText()}»`);
    await promise("with no route");

    // Escape closes the sign in alone: the place and the amount stay
    await page.locator(`${CARD} button[aria-pressed]`, { hasText: "100" }).click();
    await act.click();
    const dialog = page.locator("[data-auth-dialog]");
    await dialog.waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    const kept = await state(page);
    if (kept.amount !== "100" || !kept.url.includes("c=PK"))
      fail(`Escape in the sign in left ${kept.amount} at ${kept.url}`);

    // a new amount is read with the last methods still in place: nothing in the form moves
    featured = [CARD_ROUTE];
    await visit("c=PK");
    const pay = page.locator(`${CARD} [data-guest-pay]:not([disabled])`);
    await pay.waitFor({ state: "attached" });
    const height = () => page.locator(SCROLL).evaluate((el) => el.scrollHeight);
    const [was, amounts] = [await height(), page.locator(`${CARD} button[aria-pressed]`)];
    let answer;
    held = new Promise((ok) => (answer = ok));
    // read before the browser runs any other task: the act never shows the new amount enabled
    // with the last amount's method, not even for a moment
    const now = await amounts.filter({ hasText: "100" }).evaluate(async (chip) => {
      const card = chip.closest("aside.map-card");
      chip.click();
      for (let i = 0; i < 20; i++) await null;
      return {
        reading: card.querySelector("[data-pay-route]").getAttribute("aria-busy"),
        act: card.querySelector("[data-guest-pay]").disabled,
      };
    });
    if (now.reading !== "true" || !now.act)
      fail(`the act does not wait for the new amount's methods: ${JSON.stringify(now)}`);
    if ((await height()) !== was) fail(`reading moved the form: ${was} → ${await height()}px`);
    answer();
    await pay.waitFor({ state: "attached" });

    // a country whose collection is not open: no pay panel, and the pledge instead
    await visit("c=CF");
    await page.locator(`${CARD} [data-guest-pledge]`).waitFor({ state: "visible" });
    if (!(await seen(note))) fail("in a planned country, the reason above the act is covered");
    if (await page.locator(`${CARD} [data-pay-route]`).count())
      fail("a planned country shows the pay panel");
    await promise("in a planned country");
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}, a guest`);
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

/**
 * a tablet in English: the switch to the hall has a row of its own over the longest name, a refusal
 * is said in the visitor's language, offices that could not be read are not «none», and the keyboard
 * never falls out of the form after an act.
 */
async function english(browser) {
  const where = "en 768x1024 /support";
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang: "en", width: 768, height: 1024, calm: true });
  let pays = 0;
  let answerPay;
  const refusal = {
    ok: false,
    unavailable: true,
    code: "collection_held",
    error: "التحصيل متوقّف مؤقتاً.",
  };
  await page.route("**/_serverFn/**", async (r) => {
    const url = decodeURIComponent(r.request().url());
    const json = (result) => r.fulfill({ json: { result, context: {} } });
    if (r.request().method() === "POST") {
      pays++;
      await new Promise((ok) => (answerPay = ok));
      return json(refusal);
    }
    if (url.includes('"recurring"'))
      return json({
        ...NO_ROUTES,
        featured: [CARD_ROUTE],
        others: [],
        currencies: ["USD"],
        suggestedCurrency: null,
      });
    if (!url.includes("payload=")) return json({ ok: true, available: true, ...answers });
    // the offices of the country: the read fails
    if (/"PK"/.test(url)) return r.abort();
    return r.continue();
  });
  const inCard = () =>
    page.evaluate((sel) => !!document.activeElement?.closest(sel), CARD).catch(() => false);
  try {
    await page.goto(`${BASE}/support?c=CF`, { waitUntil: "load" });
    await page.locator(".map-top").waitFor({ state: "visible" });
    await still(page);
    const covered = await page.locator(".map-top").evaluate((top) => {
      const box = (el) => el.getBoundingClientRect();
      const bar = [...top.querySelectorAll("nav, button")].map(box);
      const link = document.querySelector("[data-view-switch]");
      const sw = link && box(link);
      return !sw || bar.some((b) => b.top < sw.bottom && b.bottom > sw.top);
    });
    if (covered) fail("the switch to the hall covers the map's path or its search");

    await page.goto(`${BASE}/support?c=PK`, { waitUntil: "load" });
    const pay = page.locator(`${CARD} [data-guest-pay]:not([disabled])`);
    await pay.waitFor({ state: "attached" });
    await still(page);

    // offices that could not be read: said so, with a way to read them again
    await page.locator(`${CARD} [data-level="office"]`).click();
    const again = page.locator(`${CARD} [data-offices-retry]`);
    await again.waitFor({ state: "visible" });
    const said = await page.locator(`${CARD} [data-sheet-body]`).innerText();
    if (/no active office/i.test(said)) fail("offices that failed to load are said to be none");
    await page.locator(`${CARD} [data-level="country"]`).click();

    // the act keeps the focus while it runs, and a second press starts nothing
    await pay.focus();
    await page.keyboard.press("Enter");
    await page.locator(`${CARD} [data-guest-pay][aria-disabled=true]`).waitFor();
    await page.keyboard.press("Enter");
    if (
      !(await page
        .locator(`${CARD} [data-guest-pay]`)
        .evaluate((el) => el === document.activeElement))
    )
      fail(`while it runs the focus is on ${await focused(page)}`);
    answerPay();
    const alert = page.locator(`${CARD} [role=alert]`).first();
    await alert.waitFor({ state: "visible" });
    if (pays !== 1) fail(`two presses started ${pays} payments`);
    const text = await alert.innerText();
    if (/[\u0600-\u06ff]/.test(text) || !/\w{4}/.test(text)) fail(`the refusal says «${text}»`);
    if (!(await inCard())) fail(`after the refusal the focus is on ${await focused(page)}`);

    // «support again» in the trial returns to the form with the focus in it
    await openCard(page, "PK", NAMES.en.PK);
    await page.locator(ACT).focus();
    await page.keyboard.press("Enter");
    const more = page.locator(`${CARD} [data-again]`);
    await more.waitFor({ state: "visible" });
    await more.focus();
    await page.keyboard.press("Enter");
    await page.locator(ACT).waitFor({ state: "attached" });
    if (!(await inCard())) fail(`after «support again» the focus is on ${await focused(page)}`);
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}, a guest`);
}

/** a visitor with a session of this build's own project; its server is answered here, never asked */
async function signIn(ctx) {
  const url =
    process.env.VITE_SUPABASE_URL ??
    readFileSync(".env", "utf8").match(/^VITE_SUPABASE_URL=["']?([^\s"']+)/m)[1];
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    aud: "authenticated",
    role: "authenticated",
    email: "visitor@example.org",
    app_metadata: {},
    user_metadata: {},
  };
  const exp = Math.floor(Date.now() / 1000) + 36_000;
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: user.id, exp })}.e2e`;
  await ctx.addInitScript(
    ([k, v]) => localStorage.setItem(k, v),
    [
      sessionStorageKey(url),
      JSON.stringify({
        access_token: token,
        refresh_token: "e2e",
        token_type: "bearer",
        expires_in: 36_000,
        expires_at: exp,
        user,
      }),
    ],
  );
  await ctx.route("**/auth/v1/user*", (r) => r.fulfill({ json: user }));
  await ctx.route("**/rest/v1/user_roles*", (r) => r.fulfill({ json: [] }));
}

/** the header fits every width: nothing scrolls sideways, is cut or stands over its neighbour */
async function header(browser, lang, signedIn) {
  const where = `${lang} header, signed ${signedIn ? "in" : "out"}`;
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang, width: 1280, height: 900, calm: true });
  try {
    if (signedIn) await signIn(ctx);
    for (const path of ["/legal/faq", "/try"]) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(`${BASE}${path}`, { waitUntil: "load" });
      await settle(page);
      if (signedIn)
        await page
          .locator(
            path === "/try"
              ? '[data-header-bar] [data-try-real="continue"]'
              : '[data-header-bar] [aria-controls="notification-panel"]',
          )
          .first()
          .waitFor({ state: "attached" });
      for (const width of [320, 360, 390, 683, 768, 820, 1024, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(120);
        const bad = await page.evaluate(() => {
          const page = document.documentElement;
          const bar = document.querySelector("[data-header-bar]");
          const out = [];
          if (page.scrollWidth > page.clientWidth)
            out.push(`page +${page.scrollWidth - page.clientWidth}`);
          for (const row of [bar, bar.querySelector("[data-trial-compact]")])
            if (row && row.scrollWidth > row.clientWidth)
              out.push(`row +${row.scrollWidth - row.clientWidth}`);
          const seen = [...bar.querySelectorAll("a, button")]
            .map((el) => [
              el.getAttribute("aria-label") ?? el.textContent.trim(),
              el.getBoundingClientRect(),
            ])
            .filter(([, b]) => b.width > 0);
          // the bar's own side padding (px-4) stays clear, so the ends line up with the page
          const box = bar.getBoundingClientRect();
          seen.forEach(([name, b], i) => {
            if (b.left < box.left + 15 || b.right > box.right - 15)
              out.push(`${name} past the edge`);
            if (b.width < 43.5 || b.height < 43.5) out.push(`${name} is ${b.width}x${b.height}`);
            for (const [other, o] of seen.slice(i + 1))
              if (b.left < o.right - 1 && o.left < b.right - 1) out.push(`${name} over ${other}`);
          });
          return out;
        });
        if (bad.length) fail(`${path} at ${width}: ${bad.join(", ")}`);
      }
    }
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

const browser = await chromium.launch();
// two at a time: most of a run is the camera's own flight, and every wait is for a condition
const queue = [
  ...RUNS.map((r) => () => run(browser, r)),
  ...[real, english, zoomed, longName].map((f) => () => f(browser)),
  ...["ar", "en"].flatMap((lang) => [false, true].map((on) => () => header(browser, lang, on))),
];
const lane = async () => {
  for (let job = queue.shift(); job; job = queue.shift()) await job();
};
await Promise.all([lane(), lane()]);
await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nthe support card holds on every size");
