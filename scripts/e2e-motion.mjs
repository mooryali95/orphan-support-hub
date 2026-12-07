#!/usr/bin/env node
// الحركة المقيّدة: من طلب تقليل الحركة يرى الحالة الأخيرة من أوّل رسم، بالعربية عند ٣٦٠.
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-motion.mjs
//
// يفحص أرقام الأثر في الرئيسية: الإطار المرئيّ يساوي القيمة النهائية (لا صفر) قبل أيّ
// انتظار، ولا عنصر لحرفٍ عربيّ واحد في أيّ عنوان. اللقطة المرجعية عند ٣٦٠ بالعربية في
// e2e-visual (مراجعها من CI وحده).
import { requireDeps } from "./e2e-deps.mjs";
import { ensureServer } from "./e2e-server.mjs";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-motion", 5);

const { chromium } = requireDeps(["playwright"]).playwright;
const server = await ensureServer();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 360, height: 800 },
  locale: "ar",
  reducedMotion: "reduce",
});
await ctx.addCookies([
  { name: "kh_lang", value: "ar", domain: new URL(server.base).hostname, path: "/" },
]);
const page = withTimeouts(await ctx.newPage());
const failures = [];
await page.goto(server.base + "/", { waitUntil: "commit" });
await page.waitForSelector("body");
const first = await page.evaluate(() =>
  [...document.querySelectorAll("[data-count-up]")].map((el) => ({
    shown: el.textContent,
    final: el.nextElementSibling?.textContent,
  })),
);
for (const n of first)
  if (n.shown !== n.final) failures.push(`first paint ${n.shown} != final ${n.final}`);
await settle(page);
const after = await page.evaluate(() => ({
  dir: document.documentElement.dir,
  over: document.documentElement.scrollWidth - window.innerWidth,
  oneChar: [...document.querySelectorAll("h1 span, h2 span, [data-count-up] span")].filter((s) =>
    /^[؀-ۿ]$/.test(s.textContent ?? ""),
  ).length,
  counts: [...document.querySelectorAll("[data-count-up]")].map((el) => [
    el.textContent,
    el.nextElementSibling?.textContent,
  ]),
}));
if (after.dir !== "rtl") failures.push(`dir=${after.dir}`);
if (after.over > 0) failures.push(`horizontal scroll ${after.over}px`);
if (after.oneChar) failures.push(`${after.oneChar} one-letter Arabic spans`);
for (const [shown, final] of after.counts)
  if (shown !== final) failures.push(`reduced motion ${shown} != ${final}`);
await browser.close();
await server.stop?.();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`motion: ${after.counts.length} figures final at first paint (ar 360, reduced)`);
