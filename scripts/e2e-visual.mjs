#!/usr/bin/env node
// لقطات الانحدار البصري (المرحلة الثالثة): المسارات الحقيقية الأساسية عند ٣٦٠
// و٣٩٠ و١٢٨٠ بكسل، بالعربية والإنجليزية، على ناتج البناء كما في الإنتاج:
//
//   npx vite build && (node scripts/serve-worker.mjs &) && npm run test:visual
//   npm run test:visual -- --update     # يعيد كتابة اللقطات المرجعية
//
// تُقارَن كلّ لقطة بمرجعها في tests/visual/baselines بـ pixelmatch، وتفشل إن
// تجاوز الفرق VISUAL_MAX_DIFF (نسبة البكسلات، ٣٪ افتراضاً لتفاوت الخطوط بين
// الأجهزة). ويفشل كلّ مسار فيه تمريرٌ أفقي أو اتجاهٌ خاطئ أو خطأ JavaScript.
// Playwright وpngjs وpixelmatch خارج package.json كما في e2e-a11y (NODE_PATH).
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const pixelmatch = require("pixelmatch");

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173";
const UPDATE = process.argv.includes("--update");
const MAX_DIFF = Number(process.env.VISUAL_MAX_DIFF ?? 0.03);
const DIR = "tests/visual/baselines";
const OUT = process.env.VISUAL_OUT ?? "visual-diff";
// مسارات حقيقية لا تجريبية (لا /try) ولا تحتاج قاعدة بيانات حيّة.
const PAGES = (
  process.env.VISUAL_PAGES ?? "/,/how-it-works,/organizations,/legal/faq,/auth,/vision"
).split(",");
const WIDTHS = [360, 390, 1280];
const IGNORE = [/Failed to load resource/i, /net::ERR_/i];
// تجميد ما يتحرّك: المؤشّر والحركات والانتقالات، فلا تتذبذب اللقطة.
const FREEZE = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}`;

const failures = [];
const slug = (p) => (p === "/" ? "home" : p.slice(1).replaceAll("/", "_"));
mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch();

for (const lang of ["ar", "en"])
  for (const width of WIDTHS) {
    const ctx = await browser.newContext({
      viewport: { width, height: width < 768 ? 800 : 900 },
      locale: lang,
      reducedMotion: "reduce",
      deviceScaleFactor: 1,
    });
    const host = new URL(BASE).hostname;
    await ctx.addCookies([
      { name: "kh_theme", value: "light", domain: host, path: "/" },
      { name: "kh_lang", value: lang, domain: host, path: "/" },
    ]);
    const page = await ctx.newPage();
    let where = "";
    page.on("pageerror", (e) => failures.push(`${where}: pageerror ${e.message.slice(0, 160)}`));
    page.on("console", (m) => {
      if (m.type() === "error" && !IGNORE.some((r) => r.test(m.text())))
        failures.push(`${where}: console ${m.text().slice(0, 160)}`);
    });
    for (const path of PAGES) {
      where = `${lang} ${width} ${path}`;
      try {
        const res = await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
        if (!res || res.status() >= 500) {
          failures.push(`${where}: HTTP ${res?.status()}`);
          continue;
        }
        await page.addStyleTag({ content: FREEZE });
        await page.evaluate(() => document.fonts?.ready);
        await page.waitForTimeout(800);
        const m = await page.evaluate(() => ({
          dir: document.documentElement.dir,
          over: document.documentElement.scrollWidth - window.innerWidth,
        }));
        if (m.dir !== (lang === "ar" ? "rtl" : "ltr")) failures.push(`${where}: dir=${m.dir}`);
        if (m.over > 1) failures.push(`${where}: تمرير أفقي ${m.over}px`);
        const shot = await page.screenshot({ fullPage: false });
        const file = join(DIR, `${slug(path)}.${lang}.${width}.png`);
        if (UPDATE || !existsSync(file)) {
          writeFileSync(file, shot);
          console.log(`  + ${where}`);
          continue;
        }
        const a = PNG.sync.read(readFileSync(file));
        const b = PNG.sync.read(shot);
        if (a.width !== b.width || a.height !== b.height) {
          failures.push(`${where}: مقاس اللقطة تغيّر`);
          continue;
        }
        const diff = new PNG({ width: a.width, height: a.height });
        const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.2 });
        const ratio = n / (a.width * a.height);
        if (ratio > MAX_DIFF) {
          mkdirSync(OUT, { recursive: true });
          writeFileSync(join(OUT, `${slug(path)}.${lang}.${width}.png`), shot);
          writeFileSync(join(OUT, `${slug(path)}.${lang}.${width}.diff.png`), PNG.sync.write(diff));
          failures.push(`${where}: فرق ${(ratio * 100).toFixed(2)}٪`);
        } else console.log(`  ✓ ${where} (${(ratio * 100).toFixed(2)}٪)`);
      } catch (e) {
        failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
      }
    }
    await ctx.close();
  }

await browser.close();
if (failures.length) {
  console.error(`\n✗ ${failures.length} انحدار بصري:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`\n✓ اللقطات: ${PAGES.length} مسارات × ${WIDTHS.length} عروض × لغتان`);
