// الصفحات الحقيقية في المتصفّح بلا قاعدة ولا دفع: دوالّ الخادم مقلَّدة هنا، ولا يُسأل مزوّد.
// - رأس الموقع لا يفيض ولا يُبتر في أيّ عرض، باللغتين، لزائرٍ ومسجَّل، وقائمته تمسك التركيز.
// - من سبق الصفحةَ بالتمرير على هاتفٍ بطيء يبقى حيث هو، والعودة وإعادة التحميل تعيدان موضعه.
// - صفحات الحساب بلا تذييل: زرّ المظهر يبقى في متناول من سجّل دخوله، ولا تُمرَّر أفقياً.
// - /support لزائرٍ بلا طريق دفع، وEscape في نافذة الدخول، ودولةٌ لم يُفتح تحصيلها، ونوعٌ مجهول في
//   الرابط، وثبات لوحة الدفع، وقائمة الدول تُغلق حيث تغطّي بطاقة المكان.
// - وعلى اللوح بالإنجليزية: مبدّل القاعة لا يغطّي مسار الخريطة ولا إشعار تعذّر أرقامها، والرفض بلغة
//   الزائر، ومكاتب تعذّرت قراءتها لا يُقال إنّها معدومة، والتركيز يبقى على الفعل وهو يعمل.
// - وصفحة الطفل حين يسبق غيرُه من يضغط: تقول ذلك، وينتقل التركيز إلى ما بقي له، لا إلى أوّل الصفحة.
//
// تُشغَّل كلّها من scripts/e2e-hall-real.mjs، وتبقى بعد حذف التجربة. وتستعير منها
// scripts/e2e-support-sheet.mjs (ملفّ تجربة) أدواتها وفحص الرأس.
import { readFileSync } from "node:fs";
import { baseUrl } from "./build-output.mjs";
import { settle, withTimeouts } from "./e2e-guard.mjs";
import { serverFnNames } from "./e2e-transfers-mock.mjs";
import { sessionStorageKey } from "./role-accounts.mjs";

const BASE = baseUrl();
export const CARD = "aside.map-card";
export const AMOUNT = `${CARD} input[type=number]`;
export const SCROLL = `${CARD} [data-sheet-scroll]`;

export const failures = [];
export const failer = (where) => (what) => {
  failures.push(`${where}: ${what}`);
  console.error(`✗ ${where}: ${what}`);
};

/** the card stands still: its entrance and any smooth scroll of the page are over */
export const still = (page) =>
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
export const state = (page) =>
  page.evaluate(
    ([card, amount]) => ({
      place: document.querySelector(`${card} h2`)?.textContent?.trim() ?? null,
      amount: document.querySelector(amount)?.value ?? null,
      url: location.href,
      sameCard: document.querySelector(card)?.hasAttribute("data-e2e-same") ?? false,
    }),
    [CARD, AMOUNT],
  );

export const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return `${el?.tagName}:${el?.getAttribute("aria-label") ?? el?.textContent?.trim().slice(0, 40)}`;
  });

export async function open(browser, { lang, width, height, calm }) {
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

/** what is under the pointer at the element's own centre: itself, or something over it */
export const seen = (locator) =>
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
    // and whoever works by keyboard is back on the act that opened it, not at the top of the page
    await page
      .waitForFunction((el) => document.activeElement === el, await act.elementHandle(), {
        timeout: 3000,
      })
      .catch(() => fail("after the sign in closes, focus is not back on the act"));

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

/**
 * a tablet in English: the switch to the hall has a row of its own over the longest name, and over
 * the notice that the figures failed on a wider screen; a refusal is said in the visitor's language,
 * offices that could not be read are not «none», and neither the keyboard nor a second press of the
 * mouse leaves the act while it runs.
 */
async function english(browser) {
  const where = "en 768x1024 /support";
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang: "en", width: 768, height: 1024, calm: true });
  let pays = 0;
  let answerPay;
  // the map's figures: read, or failed
  let figures = true;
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
    if (!url.includes("payload=")) return json({ ok: true, ...answers, available: figures });
    // the offices of the country: the read fails
    if (/"PK"/.test(url)) return r.abort();
    return r.continue();
  });
  const inCard = () =>
    page.evaluate((sel) => !!document.activeElement?.closest(sel), CARD).catch(() => false);
  try {
    for (const [width, height] of [
      [768, 1024],
      [1024, 768],
      [1100, 800],
    ]) {
      figures = width < 1024;
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE}/support?c=CF`, { waitUntil: "load" });
      await page.locator(".map-top").waitFor({ state: "visible" });
      if (!figures) await page.locator(".map-top [role=status]").waitFor({ state: "visible" });
      await still(page);
      const covered = await page.locator(".map-top").evaluate((top) => {
        const box = (el) => el.getBoundingClientRect();
        const link = document.querySelector("[data-view-switch]");
        const sw = link && box(link);
        const under = (b) =>
          b.top < sw.bottom && b.bottom > sw.top && b.left < sw.right && b.right > sw.left;
        return !sw || [...top.querySelectorAll("nav, button, [role=status]")].map(box).some(under);
      });
      if (covered) fail(`at ${width} the switch to the hall covers the map's own top row`);
    }
    figures = true;
    await page.setViewportSize({ width: 768, height: 1024 });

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

    // the act keeps the focus while it runs, and a second press, by key or mouse, starts nothing
    await pay.focus();
    await page.keyboard.press("Enter");
    await page.locator(`${CARD} [data-guest-pay][aria-disabled=true]`).waitFor();
    const act = page.locator(`${CARD} [data-guest-pay]`);
    const at = await act.boundingBox();
    for (const [how, press] of [
      ["Enter", () => page.keyboard.press("Enter")],
      ["the mouse", () => page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)],
    ]) {
      await press();
      if (!(await act.evaluate((el) => el === document.activeElement)))
        fail(`pressed again by ${how} while it runs, the focus is on ${await focused(page)}`);
    }
    answerPay();
    const alert = page.locator(`${CARD} [role=alert]`).first();
    await alert.waitFor({ state: "visible" });
    if (pays !== 1) fail(`two presses started ${pays} payments`);
    const text = await alert.innerText();
    if (/[\u0600-\u06ff]/.test(text) || !/\w{4}/.test(text)) fail(`the refusal says «${text}»`);
    if (!(await inCard())) fail(`after the refusal the focus is on ${await focused(page)}`);
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}, a guest`);
}

/** a place chosen on the map: the open list goes where it would cover the card, and stays beside it */
async function listAndCard(browser, width, stays) {
  const where = `ar ${width} /support, the list`;
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang: "ar", width, height: 844, calm: true });
  await page.route("**/_serverFn/**", (r) =>
    r.request().url().includes("payload=")
      ? r.abort()
      : r.fulfill({ json: { result: { ok: true, available: true, ...answers }, context: {} } }),
  );
  try {
    await page.goto(`${BASE}/support`, { waitUntil: "load" });
    const place = page.locator('.map-active[data-country="PK"]').first();
    await place.waitFor({ state: "attached" });
    const list = page.locator("#support-map [role=dialog]");
    // phones open it themselves
    if (width >= 640) await page.locator(".map-top button[aria-expanded]").last().click();
    await list.waitFor({ state: "visible" });
    await place.focus();
    await page.keyboard.press("Enter");
    await page.locator(`${CARD} h2`).waitFor({ state: "visible" });
    await still(page);
    if ((await list.count()) > 0 !== stays)
      fail(stays ? "it closed beside the card" : "it stayed open over the card");
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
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

/** how far the page scrolls sideways (px) */
const sideways = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * the header of `path` fits every width: nothing scrolls sideways, is cut or stands over its
 * neighbour, and its open menu holds the keyboard. `ready` is what shows once the session is read.
 */
export async function header(browser, { lang, signedIn, path, ready }) {
  const where = `${lang} header of ${path}, signed ${signedIn ? "in" : "out"}`;
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang, width: 1280, height: 900, calm: true });
  try {
    if (signedIn) await signIn(ctx);
    await page.goto(`${BASE}${path}`, { waitUntil: "load" });
    await settle(page);
    if (signedIn)
      await page.locator(`[data-header-bar] ${ready}`).first().waitFor({ state: "attached" });
    for (const width of [320, 360, 390, 430, 683, 768, 820, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(120);
      const bad = await page.evaluate(() => {
        const bar = document.querySelector("[data-header-bar]");
        const out = [];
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
          if (b.left < box.left + 15 || b.right > box.right - 15) out.push(`${name} past the edge`);
          if (b.width < 43.5 || b.height < 43.5) out.push(`${name} is ${b.width}x${b.height}`);
          for (const [other, o] of seen.slice(i + 1))
            if (b.left < o.right - 1 && o.left < b.right - 1) out.push(`${name} over ${other}`);
        });
        return out;
      });
      const over = await sideways(page);
      if (over > 0) bad.push(`page +${over}`);
      if (bad.length) fail(`at ${width}: ${bad.join(", ")}`);
      // the open menu holds the keyboard both ways, whatever of it shows at this width
      const button = page.locator('[data-header-bar] [aria-controls="site-mobile-nav"]');
      if (!(await button.isVisible())) continue;
      await button.focus();
      await page.keyboard.press("Enter");
      await page.locator("#site-mobile-nav").waitFor({ state: "visible" });
      const on = (sel) => page.evaluate((s) => document.activeElement?.closest(s) !== null, sel);
      await button.focus();
      await page.keyboard.press("Shift+Tab");
      if (!(await on("#site-mobile-nav"))) fail(`at ${width}: Shift+Tab does not enter the menu`);
      await page.keyboard.press("Tab");
      if (!(await on("[aria-controls=site-mobile-nav]")))
        fail(`at ${width}: Tab leaves the open menu for ${await focused(page)}`);
      await page.keyboard.press("Escape");
    }
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

/** the account pages have no footer: a signed in visitor finds the appearance at every width */
async function account(browser) {
  const where = "the appearance on /workspaces, signed in";
  const fail = failer(where);
  const before = failures.length;
  // the pages stay Arabic for a visitor in English, inside an English document
  const { ctx, page } = await open(browser, { lang: "en", width: 1024, height: 800, calm: true });
  try {
    await signIn(ctx);
    await page.goto(`${BASE}/workspaces`, { waitUntil: "load" });
    await page.locator("[data-header-bar]").waitFor({ state: "visible" });
    const menu = page.locator('[data-header-bar] [aria-controls="site-mobile-nav"]');
    const theme = page.getByRole("button", { name: /المظهر/ });
    for (const width of [683, 1024, 1194, 1279, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(120);
      const over = await sideways(page);
      if (over > 0) fail(`at ${width} the page scrolls sideways by ${over}px`);
      const inMenu = await menu.isVisible();
      if (inMenu) await menu.click();
      const shown = await theme.count();
      if (shown !== 1) fail(`at ${width} it is shown ${shown} times`);
      if (inMenu) await menu.click();
    }
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

/** a slow phone: the page is read, and scrolled, before its scripts arrive */
export async function reader(browser) {
  const where = "a reader who scrolled before /legal/faq came alive";
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang: "ar", width: 390, height: 844, calm: true });
  let arrive;
  const scripts = new Promise((r) => (arrive = r));
  await page.route("**/*", async (r) => {
    if (r.request().resourceType() === "script") await scripts;
    return r.continue();
  });
  const at = async (y, what) => {
    const there = await page
      .waitForFunction((y) => Math.abs(scrollY - y) < 2, y, { timeout: 4000 })
      .catch(() => null);
    if (!there) fail(`${what}: at ${await page.evaluate(() => Math.round(scrollY))}, not ${y}`);
  };
  const alive = async () => {
    await page.waitForFunction(() =>
      Object.keys(document.querySelector("main h1") ?? {}).some((k) => k.startsWith("__react")),
    );
    await settle(page);
  };
  try {
    await page.goto(`${BASE}/legal/faq`, { waitUntil: "commit" });
    await page.waitForFunction(
      () => document.readyState !== "loading" && document.body.scrollHeight > innerHeight + 600,
    );
    await page.evaluate(() => scrollTo(0, 500));
    arrive();
    await alive();
    await at(500, "she was moved");
    await page.reload({ waitUntil: "load" });
    await alive();
    await at(500, "a reload lost her place");
    const next = page.locator('footer a[href="/legal/terms"]').first();
    await next.scrollIntoViewIfNeeded();
    const left = await page.evaluate(() => Math.round(scrollY));
    await next.click();
    await page.waitForURL("**/legal/terms");
    await at(0, "the next page did not open at its top");
    await page.goBack();
    await page.waitForURL("**/legal/faq");
    await at(left, "the way back lost her place");
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

const CHILD = {
  id: "44444444-4444-4444-8444-444444444444",
  code: "E2E-1",
  display_name: "ليلى",
  country: "Pakistan",
  country_code: "PK",
  currency: "USD",
  monthly_need: 100,
  funded_monthly: 0,
  status: "approved",
  needs: [],
};

/**
 * someone else reached the child between opening the page and pressing the act: the page then says so,
 * and whoever works by keyboard stands on what is left to do, not at the top of the page. The other one
 * holds all of the need ("held"), or a part of it: the sheet then offers what is left ("over"), or the
 * server refuses the larger request and the amount becomes what is left ("big")
 */
async function overtaken(browser, { lang, signedIn, how = "held" }) {
  const where = `${lang} 360 a child's page, ${signedIn ? "a member" : "a guest"} is refused (${how})`;
  const fail = failer(where);
  const before = failures.length;
  const { ctx, page } = await open(browser, { lang, width: 360, height: 780, calm: true });
  let names = new Map();
  let taken = false;
  const left = how === "held" ? 0 : 40;
  const refusal = {
    held: { ok: false, code: "child_taken", error: "لم يبق لكفالتك مكانٌ عند هذا الطفل." },
    over: { ok: false, needsExcessConfirmation: true, gap: 40, excess: 60, suggestions: [] },
    big: { ok: false, code: "request_too_big", args: ["40", "USD"], error: "بقي 40 $." },
  }[how];
  const said = {
    getPublicOrphan: () => ({ orphan: CHILD, failed: false }),
    getOrphanViewAuthed: () => ({ orphan: CHILD }),
    getChildSupportOpen: () => true,
    getChildOffer: () => ({
      need: 100,
      currency: "USD",
      room: taken ? left : 100,
      state: !taken ? "open" : left ? "part" : "reserved",
      guest: !taken,
      mine: null,
      gave_once: false,
    }),
    getCheckoutOptions: () => ({
      ...NO_ROUTES,
      featured: [CARD_ROUTE],
      others: [],
      currencies: ["USD"],
      suggestedCurrency: null,
    }),
    createSponsorship: () => ((taken = true), refusal),
    startGuestChildCheckout: () => ((taken = true), refusal),
  };
  await page.route("**/_serverFn/**", (r) => {
    const fn = names.get(new URL(r.request().url()).pathname.split("/").pop());
    return said[fn]
      ? r.fulfill({ json: { result: said[fn](), context: {} } })
      : r.fulfill({ status: 500, body: "{}" });
  });
  try {
    names = serverFnNames();
    if (signedIn) await signIn(ctx);
    // read here, not by the server: the first page is one that asks for nothing
    await page.goto(`${BASE}/legal/faq`, { waitUntil: "load" });
    await page.waitForFunction(() =>
      Object.keys(document.querySelector("main h1") ?? {}).some((k) => k.startsWith("__react")),
    );
    await page.evaluate((id) => history.pushState({}, "", `/orphans/${id}`), CHILD.id);
    // her own act, once it is hers to press: before the session is read a member meets the guest's
    const act = page.locator(
      signedIn
        ? "button[data-start]:not([data-sponsor-sign-in], [disabled])"
        : "[data-guest-child-monthly] button[data-start]:not([disabled])",
    );
    await act.waitFor({ state: "visible" });
    await act.focus();
    await page.keyboard.press("Enter");
    const standsOn = (what) =>
      page
        .waitForFunction((sel) => document.activeElement?.matches(sel), what, { timeout: 3000 })
        .catch(async () => fail(`the focus is on ${await focused(page)}, not on ${what}`));
    const form = "#amount, button[data-start]";
    if (how === "held") {
      await page.locator('[data-child-offer="reserved"]').waitFor({ state: "visible" });
      await standsOn('[data-child-offer] a[href^="/orphans"]');
    } else if (how === "over") {
      await standsOn("[data-excess-offer]");
      // the first of its two acts takes what is left and closes the offer: he goes on from the form
      await page.locator("[data-excess-offer] button").first().press("Enter");
      await page.locator("[data-excess-offer]").waitFor({ state: "detached" });
      await standsOn(form);
    } else await standsOn(form);
    if (how !== "held")
      await page
        .waitForFunction(() => document.querySelector("#amount")?.value === "40")
        .catch(() => fail("the amount is not the 40 that is left"));
    if ((await sideways(page)) > 0) fail("the page scrolls sideways");
  } catch (e) {
    fail(String(e).split("\n")[0]);
  }
  await ctx.close();
  if (failures.length === before) console.log(`✓ ${where}`);
}

/** two at a time: every wait is for a condition, and a run is mostly waiting */
export async function lanes(jobs) {
  const queue = [...jobs];
  const lane = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await job();
  };
  await Promise.all([lane(), lane()]);
}

/** every check of the real pages; what failed is in `failures` */
export const realPages = (browser) =>
  lanes([
    () => real(browser),
    () => english(browser),
    () => listAndCard(browser, 390, false),
    () => listAndCard(browser, 1280, true),
    () => account(browser),
    () => reader(browser),
    ...["ar", "en"].flatMap((lang) =>
      [
        { signedIn: false },
        { signedIn: true },
        { signedIn: true, how: "over" },
        { signedIn: true, how: "big" },
      ].map((who) => () => overtaken(browser, { lang, ...who })),
    ),
    ...["ar", "en"].flatMap((lang) =>
      [false, true].map((signedIn) => () => {
        const ready = '[aria-controls="notification-panel"]';
        return header(browser, { lang, signedIn, path: "/legal/faq", ready });
      }),
    ),
  ]);
