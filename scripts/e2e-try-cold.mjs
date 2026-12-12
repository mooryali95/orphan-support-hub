#!/usr/bin/env node
// تحميلٌ بارد لكلّ مسار دورٍ في التجربة على عرض 360: سياق متصفّحٍ جديد لكلّ صفحة (بلا ذاكرةٍ
// ولا تخزين)، ويفشل عند أوّل pageerror، ومنها أعطال الإماء 418 و419 و423 و425.
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-try-cold.mjs
//   BASE_URL=https://… node scripts/e2e-try-cold.mjs
//
// ملفّ تجربة: مدرجٌ في trial.manifest.json ويُحذف مع التجربة.
import { baseUrl } from "./build-output.mjs";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-try-cold", 10);

/** طفلٌ نموذجي ثابت لصفحات تحتاج طفلاً (الدفع وملفّ الطفل). */
export const SAMPLE_CHILD = "try-01";

/**
 * مسارات التجربة من أسماء ملفّاتها نفسها، فلا يسقط دورٌ جديد من الفحص: كلّ `try.*.tsx` بلا
 * معامل، ثم صفحات الطفل والدفع بطفلٍ نموذجي.
 */
export function tryRoutes(dir) {
  const paths = new Set(["/try"]);
  for (const f of readdirSync(dir)) {
    const m = /^try\.(.+?)(?:\.lazy)?\.tsx$/.exec(f);
    if (!m || f.includes(".test.")) continue;
    const segs = m[1].split(".");
    if (segs.some((s) => s.includes("$") || s.endsWith("_"))) continue;
    if (segs[0] === "index" || segs[0] === "lazy") continue;
    paths.add(`/try/${segs.filter((s) => s !== "index").join("/")}`);
  }
  paths.add(`/try/${SAMPLE_CHILD}`);
  paths.add(`/try/pay?child=${SAMPLE_CHILD}&amount=30&cadence=monthly`);
  return [...paths].sort();
}

const isMain = import.meta.url === pathToFileURL(process.argv[1] ?? "").href;
if (isMain) {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const BASE = baseUrl();
  const routesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "routes");
  const failures = [];
  const browser = await chromium.launch();
  for (const lang of ["ar", "en"])
    for (const path of tryRoutes(routesDir)) {
      const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: lang });
      if (lang === "en") await ctx.addCookies([{ name: "kh_lang", value: "en", url: BASE }]);
      const page = withTimeouts(await ctx.newPage());
      page.on("pageerror", (e) => failures.push(`${lang} ${path}: ${e.message.split("\n")[0]}`));
      try {
        await page.goto(BASE + path, { waitUntil: "load", timeout: 30_000 });
        await settle(page);
        await page.waitForTimeout(500);
        // «أثري» في التجربة: كلّ تسليمٍ عيّنة في دولة الطفل المكفول وحدها (لا «تيرانا» لطفلةٍ في
        // مصر)، موسومٌ «مثال» بلا «بمستند»، وبلا تمريرٍ أفقي على 360.
        if (path === "/try/impact") {
          const places = await page
            .locator("[data-delivery-place]")
            .evaluateAll((els) => [
              ...new Set(els.map((e) => e.getAttribute("data-delivery-place"))),
            ]);
          const unsampled = await page
            .locator("[data-delivery-place]:not([data-delivery-sample])")
            .count();
          const text = await page.locator("main").innerText();
          const wide = await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          );
          if (places.length !== 1) failures.push(`${lang} ${path}: delivery places ${places}`);
          else if (!text.includes(places[0]))
            failures.push(`${lang} ${path}: ${places[0]} is not the sponsored child's country`);
          if (unsampled > 0) failures.push(`${lang} ${path}: a sample delivery is not marked`);
          if (
            /بمستند|with a document/.test(
              await page
                .locator("[data-delivery-sample]")
                .allInnerTexts()
                .then((t) => t.join(" ")),
            )
          )
            failures.push(`${lang} ${path}: a sample delivery claims a document`);
          if (wide) failures.push(`${lang} ${path}: horizontal scroll at 360`);
        }
        // «لوحة الانتظار» والخريطة والقاعة منظورٌ واحد (waiting-board.ar.md 4): الخريطة تفتح
        // اللوحة على الدولة نفسها، واللوحة تفتح القاعة بـ try=1 على الدولة وتعود إليها كما كانت.
        if (path === "/try/support") {
          await page.goto(BASE + "/try/support?c=SN", { waitUntil: "load", timeout: 30_000 });
          await settle(page);
          await page.locator("[data-map-to-board]").click();
          await page.waitForURL(/\/try\/board\?/, { timeout: 15_000 });
          await page.waitForSelector("[data-board-place]", { timeout: 15_000 });
          const place = await page.locator("[data-board-place]").getAttribute("data-board-place");
          const hall = await page.locator("[data-board-to-hall]").getAttribute("href");
          const map = await page.locator("[data-board-to-map]").getAttribute("href");
          if (place !== "SN") failures.push(`${lang} map→board landed on ${place}`);
          if (!/^\/hall\?try=1&c=SN&.*from=%2Ftry%2Fboard%3Fc%3DSN/.test(hall ?? ""))
            failures.push(`${lang} board→hall link ${hall}`);
          if (!/^\/try\/support\?c=SN/.test(map ?? "")) failures.push(`${lang} board→map ${map}`);
          if (!/[?&]c=SN/.test(page.url()))
            failures.push(`${lang} board link lost c: ${page.url()}`);
          await page.goto(BASE + "/try/impact", { waitUntil: "load", timeout: 30_000 });
          await settle(page);
          await page.waitForTimeout(500);
          const back = await page.locator("[data-impact-to-board]").getAttribute("href");
          if (!/^\/try\/board\?c=SN/.test(back ?? ""))
            failures.push(`${lang} «أثري» → board link ${back}`);
        }
      } catch (e) {
        failures.push(`${lang} ${path}: ${String(e).split("\n")[0]}`);
      }
      await ctx.close();
    }
  await browser.close();
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
  console.log("try cold load: ok");
}
