#!/usr/bin/env node
// تحميلٌ بارد لكلّ واجهات الأدوار في «جرّب»: كلّ مسارٍ يُفتح عدّة مرّات في سياقٍ جديد
// (بلا ذاكرةٍ مؤقّتة ولا تخزين)، على 360 و1280، بالعربية والإنجليزية. يفشل عند أيّ
// pageerror (ومنه خطأ الإماهة 418) أو إن رجع العنوان إلى العنوان العامّ لـ«جرّب».
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-try-cold.mjs
//   PASSES=5 node scripts/e2e-try-cold.mjs
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.env.BASE_URL ?? "http://localhost:4173";
const PASSES = Number(process.env.PASSES ?? 3);
export const ROLE_ROUTES = [
  "/try/country",
  "/try/office",
  "/try/supervisor",
  "/try/decider",
  "/try/admin",
  "/try/journey",
  "/try/cycle",
  "/try/guardian",
  "/try/org",
];
const VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 1280, height: 800 },
];
const GENERIC = { ar: "جرّب المنصّة ·", en: "Try the platform ·" };

const failures = [];
const browser = await chromium.launch();
for (let pass = 1; pass <= PASSES; pass++)
  for (const lang of ["ar", "en"])
    for (const viewport of VIEWPORTS)
      for (const path of ROLE_ROUTES) {
        const label = `pass ${pass} ${lang} ${viewport.width} ${path}`;
        const ctx = await browser.newContext({ viewport, locale: lang });
        if (lang === "en") await ctx.addCookies([{ name: "kh_lang", value: "en", url: BASE }]);
        const page = await ctx.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => {
          if (m.type() === "error" && /#418|#423|hydrat/i.test(m.text())) errors.push(m.text());
        });
        const res = await page.goto(BASE + path, { waitUntil: "networkidle" });
        await page.waitForTimeout(300);
        if (!res || res.status() >= 500) failures.push(`${label}: status ${res?.status()}`);
        for (const e of errors) failures.push(`${label}: pageerror ${e.slice(0, 160)}`);
        const title = await page.title();
        if (title.startsWith(GENERIC[lang])) failures.push(`${label}: generic title "${title}"`);
        if (process.env.SHOW) console.log(label, title);
        await ctx.close();
      }
await browser.close();
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`try cold: ${PASSES} passes clean`);
