#!/usr/bin/env node
// الرحلة الحقيقية لا تنزلق إلى التجربة عبر القاعة: من الصفحة الأولى وصفحة الدعم والخريطة، كلّ
// رابطٍ إلى القاعة يحمل وضعه صراحةً؛ والقاعة الحيّة (live=1 أو رابطٌ عارٍ) لا تحمل وسم التجربة؛
// ولا تُدخل القاعة الجلسة في وضع التجربة، فالرجوع إلى الصفحات الحقيقية بلا شريط التجربة.
// ثم الصفحات الحقيقية نفسها: الرأس في كلّ عرض، وصفحات الحساب، و/support (scripts/e2e-real-pages.mjs).
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-hall-real.mjs
//   BASE_URL=http://127.0.0.1:5173 node scripts/e2e-hall-real.mjs
import { baseUrl } from "./build-output.mjs";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";
import { failures as pageFailures, realPages } from "./e2e-real-pages.mjs";

startWatchdog("e2e-hall-real", 8);

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = baseUrl();
const failures = [];
const fail = (what, why) => {
  failures.push(`${what}: ${why}`);
  console.error(`✗ ${what}: ${why}`);
};
const ok = (what) => console.log(`✓ ${what}`);

/** the demo flag `@/lib/demo-mode` keeps in sessionStorage */
const demoOn = (page) =>
  page.evaluate(() => {
    try {
      return window.sessionStorage.getItem("platform-demo-mode") === "1";
    } catch {
      return false;
    }
  });

/** no trial mark on a real page: the trial header's compact rail or its sample lockup chip */
async function realClean(page, where) {
  if (await demoOn(page)) fail(where, "demo mode entered");
  if (await page.locator("[data-trial-compact], [data-try-real-confirm]").count())
    fail(where, "trial header on a real page");
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "ar" });
// the hall's DOM marks are what is checked; the scene itself needs no GPU here
await ctx.addInitScript(() => {
  delete window.WebGL2RenderingContext;
});
const page = withTimeouts(await ctx.newPage());

for (const path of ["/", "/support", "/offices"]) {
  await page.goto(BASE + path, { waitUntil: "load" });
  await settle(page);
  await page.waitForTimeout(400);
  await realClean(page, path);
  const hrefs = await page
    .locator("a[href^='/hall']")
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  for (const h of hrefs)
    if (!/[?&](live|me|try)=1\b/.test(h)) fail(`${path} link`, `${h} names no hall mode`);
  ok(`${path}: ${hrefs.length} hall link(s), each with its mode`);
}

// the map's and the support sheet's own links (`/hall?live=1&c=`), and a bare link left in an old
// page: the live hall, never the trial's catalogue or its «أثري (التجربة)»
for (const path of ["/hall?live=1&c=LK&from=%2Fsupport", "/hall?c=YE&from=%2Fsupport", "/hall"]) {
  await page.goto(BASE + "/support", { waitUntil: "load" });
  await settle(page);
  await page.goto(BASE + path, { waitUntil: "load" });
  await page.waitForSelector(".hall", { timeout: 30_000 });
  await page.waitForTimeout(600);
  if (await page.locator("[data-hall-trial]").count()) fail(path, "trial hall");
  if (!(await page.locator("[data-hall-live]").count())) fail(path, "no live hall mark");
  if (await page.getByText("(التجربة)").count()) fail(path, "trial wording in the live hall");
  if (await demoOn(page)) fail(path, "the hall entered demo mode");
  await page.goBack({ waitUntil: "load" });
  await settle(page);
  await page.waitForTimeout(400);
  await realClean(page, `${path} → back`);
  ok(`${path}: live hall, and back on /support with no trial`);
}

// the trial still opens its own hall by its explicit link, without flipping the session; once the
// trial is removed (scripts/remove-trial.mjs) there is no such hall
if (existsSync(new URL("../src/routes/try.tsx", import.meta.url))) {
  await page.goto(BASE + "/hall?try=1", { waitUntil: "load" });
  await page.waitForSelector(".hall", { timeout: 30_000 });
  await page.waitForTimeout(600);
  if (!(await page.locator("[data-hall-trial]").count())) fail("/hall?try=1", "no trial hall");
  if (await demoOn(page)) fail("/hall?try=1", "the hall entered demo mode");
  await page.goto(BASE + "/", { waitUntil: "load" });
  await settle(page);
  await realClean(page, "/ after the trial hall");
  ok("/hall?try=1: trial hall, and the real home stays real afterwards");
}
await ctx.close();

await realPages(browser);
failures.push(...pageFailures);

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} failure(s)`);
  process.exit(1);
}
console.log("\nall hall/real journey checks passed");
