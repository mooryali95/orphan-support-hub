#!/usr/bin/env node
// اختبار المتصفّح لمنصة الرؤية والتوجهات (/vision) — لا يحتاج قاعدة بيانات:
// المنظومة كلّها في متصفّح الزائر، فيُشغَّل في CI على ناتج البناء.
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-vision.mjs
//   BASE_URL=http://127.0.0.1:5173 node scripts/e2e-vision.mjs     # على خادم التطوير
//
// ١) كلّ صفحة بالعربية والإنجليزية، حاسوباً وجوالاً: تُحمَّل، ولها عنوانٌ رئيسي،
//    واتجاهها صحيح، ولا أخطاء JavaScript، ولا تمرير أفقي.
// ٢) الرحلات بالأدوار الثلاثة: الداعم يتبرّع فيرى ملفات الأطفال وإيصاله؛ المشرف
//    يسجّل جلسة؛ صاحب القرار يقدّم شهراً ويجرّب «ماذا لو» ويعتمد قراراً.
// ٣) فحص الوصول (axe، WCAG A/AA) داخل كلّ دور بعد الدخول — إن توفّر axe-core.
import { baseUrl } from "./build-output.mjs";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-vision", 20);

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
let axeSrc = null;
try {
  axeSrc = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
} catch {
  console.warn("! axe-core غير مثبّت — يُتخطّى فحص الوصول");
}

const BASE = baseUrl();
const PAGES = [
  "/vision",
  "/vision/operations",
  "/vision/decision",
  "/vision/network",
  "/vision/journey",
  "/hall",
  "/vision/impact",
  "/vision/cycle",
  "/vision/payments",
  "/vision/me",
];
// ميزانية الأداء: ما يُنزَّل من JS وCSS مضغوطاً لكلّ صفحة (اليوم نحو 360–383KB).
// رُفعت من 380 إلى 385 بعد مساعد «سؤالي» (تنسيقاته في CSS المشتركة).
// ثم إلى 387 مع رموز المرحلة الأولى (warning/info والكثافة والحركة) في CSS المشتركة (~0.5KB).
// ثم إلى 388 مع أصناف الورقة السفلية ولبنات المرحلة الثالثة في CSS المشتركة (~0.4KB).
const BUDGET_KB = Number(process.env.VISION_BUDGET_KB ?? 388);
// قاعة الأثر تحمّل three.js والمعالجة السينمائية كسولاً عند فتحها وحدها.
// خُفّضت من 900 إلى 600: المشهد ينتظر نيّة الزائر، فالتحميل الأوّل بوابةٌ ثابتة.
const HALL_KB = Number(process.env.HALL_BUDGET_KB ?? 600);
// `/vision/hall` رابطٌ قديم يُحوَّل إلى `/hall`: يُوزن بميزانيتها، فلا يفلت من الوزن.
const PAGE_BUDGET_KB = { "/hall": HALL_KB, "/vision/hall": HALL_KB };
const IGNORE = [/Failed to load resource/i, /net::ERR_/i];
const failures = [];
const fail = (where, msg) => failures.push(`${where}: ${msg}`);
const ok = (msg) => console.log(`  ✓ ${msg}`);

const browser = await chromium.launch();

async function watch(page, where) {
  page.on("pageerror", (e) => fail(where, `pageerror ${e.message.slice(0, 160)}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !IGNORE.some((r) => r.test(m.text())))
      fail(where, `console ${m.text().slice(0, 160)}`);
  });
}

async function axe(page, where) {
  if (!axeSrc) return;
  // بعد انتهاء حركات الظهور: axe يقيس التباين على الشفافية الوسيطة فيخطئ.
  await page.waitForTimeout(1200);
  await page.addScriptTag({ content: axeSrc });
  const v = await page.evaluate(async () =>
    // eslint-disable-next-line no-undef
    // preload:false — لا يجلب أوراق الأنماط الخارجية بنفسه (يخالف connect-src).
    (
      await axe.run("main", {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa"],
        preload: false,
      })
    ).violations.map((x) => `${x.id}(${x.nodes.length}) ${x.nodes[0]?.target}`),
  );
  if (v.length) fail(where, `axe ${v.join(" | ")}`);
}

// ── ١) الصفحات ─────────────────────────────────────────────────────
for (const [lang, dir] of [
  ["ar", "rtl"],
  ["en", "ltr"],
])
  for (const [vp, viewport] of [
    ["desktop", { width: 1280, height: 800 }],
    ["mobile", { width: 390, height: 844 }],
  ]) {
    const ctx = await browser.newContext({ viewport });
    await ctx.addCookies([{ name: "kh_lang", value: lang, url: BASE }]);
    const page = withTimeouts(await ctx.newPage());
    const where = `${lang} ${vp}`;
    await watch(page, where);
    for (const path of PAGES) {
      const r = await page.goto(BASE + path, { waitUntil: "load" });
      await settle(page);
      if (!r || r.status() >= 400) fail(`${where} ${path}`, `status ${r?.status()}`);
      await page.waitForTimeout(400);
      const s = await page.evaluate(() => ({
        dir: document.documentElement.dir,
        h1: document.querySelectorAll("h1").length,
        over: document.documentElement.scrollWidth - window.innerWidth,
      }));
      if (s.dir !== dir) fail(`${where} ${path}`, `dir=${s.dir}`);
      if (!s.h1) fail(`${where} ${path}`, "no h1");
      if (s.over > 1) fail(`${where} ${path}`, `horizontal overflow ${s.over}px`);
    }
    ok(`${where}: ${PAGES.length} pages`);
    await ctx.close();
  }

// ── القاعة بلا WebGL ───────────────────────────────────────────────
// لوحات القاعة ترسمها WebGL فلا تظهر في الاختبار؛ يُثبت هنا البديل في DOM: شارة العيّنة
// ورسالة المتصفّح بلا رسمٍ ثلاثيّ، فلا تُقرأ أرقام العيّنة نتائجَ ولو تعذّر المشهد.
// زائرٌ بلا جلسة لا يرى قاعة الداعم أبداً: شارته شارة التجربة أو شارة العرض النموذجي.
for (const path of ["/hall", "/hall?try=1"]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => {
    delete window.WebGL2RenderingContext;
  });
  const page = withTimeouts(await ctx.newPage());
  await page.goto(BASE + path, { waitUntil: "load" });
  await settle(page);
  await page.waitForTimeout(600);
  const state = await page.locator(".hall").getAttribute("data-state");
  if (state !== "unsupported") fail("hall-nogl", `${path}: state ${state}`);
  const mark = page.locator("[data-hall-trial], [data-hall-live]");
  const text = (await mark.count()) ? await mark.first().innerText() : "";
  if (!/نموذجية|التجريبي/.test(text)) fail("hall-nogl", `${path}: no sample chip (${text})`);
  if (await page.locator("[data-hall-donor]").count()) fail("hall-nogl", `${path}: donor hall`);
  if (!(await page.getByText(/لا يدعم الرسم ثلاثي الأبعاد/).count()))
    fail("hall-nogl", `${path}: no fallback message`);
  if (await page.locator("#gl[data-engine]").count()) fail("hall-nogl", `${path}: engine loaded`);
  ok(`hall without WebGL ${path}: sample chip and fallback in DOM`);
  await ctx.close();
}

// ── الميزانية ───────────────────────────────────────────────────────
{
  // سياقٌ جديد لكلّ صفحة: بلا ذاكرةٍ مخبّأة، كأوّل زيارة. الإيصال يُوزن بمعرّفٍ لا وجود له:
  // حزمته واحدةٌ أيّاً كان الإيصال، فلا يحتاج تبرّعاً قبله.
  for (const path of [...PAGES, "/vision/hall", "/vision/receipt/DEMO-INV-0"]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = withTimeouts(await ctx.newPage());
    // الأجسام تُقرأ بعد الاستجابة؛ تُجمع الوعود وتُنتظر قبل الجمع.
    const sizes = [];
    let lastAsset = Date.now();
    page.on("response", (r) => {
      if (!/\.(js|css)$/.test(new URL(r.url()).pathname)) return;
      lastAsset = Date.now();
      sizes.push(
        r.body().then(
          (b) => gzipSync(b).length,
          () => 0,
        ),
      );
    });
    await page.goto(BASE + path, { waitUntil: "load" });
    await settle(page);
    // CI2: بدل networkidle — ننتظر هدوء JS وCSS وحدهما (٥٠٠ms بلا أصلٍ جديد، وحدٌّ أقصى ١٥s)
    // فلا تفلت قطعةٌ كسولة من الوزن.
    for (let t = Date.now(); Date.now() - lastAsset < 500 && Date.now() - t < 15_000;)
      await new Promise((r) => setTimeout(r, 100));
    const gz = (await Promise.all(sizes)).reduce((a, b) => a + b, 0);
    const kb = Math.round(gz / 1024);
    const limit = PAGE_BUDGET_KB[path] ?? BUDGET_KB;
    if (kb > limit) fail(`budget ${path}`, `${kb}KB gzip > ${limit}KB`);
    console.log(`  · ${path}: ${kb}KB gzip`);
    await ctx.close();
  }
  ok(`budget ≤ ${BUDGET_KB}KB gzip per page`);
}

// ── ٢ و٣) الأدوار ───────────────────────────────────────────────────
{
  // bypassCSP: لحقن axe وحده — سياسة الإنتاج تمنع أيّ سكربتٍ مضمَّن بلا nonce.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, bypassCSP: true });
  const page = withTimeouts(await ctx.newPage());
  await watch(page, "roles");
  const go = async (p) => {
    const r = await page.goto(BASE + p, { waitUntil: "load" });
    await settle(page);
    return r;
  };

  // الداعم
  await go("/vision/me");
  await page.getByRole("button", { name: /ادخل كداعم/ }).click();
  const form = page.locator("form");
  await form.locator("input[type=number]").fill("6000");
  await form.getByRole("button", { name: "ادعم الآن" }).click();
  await page.waitForTimeout(800);
  const files = await page.locator("#files-h ~ div li button").count();
  if (files < 1) fail("supporter", "no child files after donating");
  const receipt = page.getByRole("link", { name: /DEMO-INV-/ }).first();
  if (!(await receipt.count())) fail("supporter", "no receipt link");
  await axe(page, "supporter");
  ok(`supporter: donated, ${files} child files`);
  await receipt.click();
  await page.waitForURL(/\/vision\/receipt\//);
  // البصمة تُحسب بعد التركيب (crypto.subtle)، فننتظر ظهورها بدل مهلة ثابتة.
  const print = await page
    .getByText(/SHA-256/)
    .first()
    .waitFor({ timeout: 15000 })
    .then(
      () => true,
      () => false,
    );
  if (!print) fail("receipt", "no fingerprint");
  ok("receipt opens with its fingerprint");

  // المشرف
  await go("/vision/me");
  await page.getByRole("button", { name: /تبديل الدور/ }).click();
  await page.getByRole("button", { name: /ادخل كمشرف/ }).click();
  const sessions = () =>
    page.evaluate(() =>
      (JSON.parse(sessionStorage.getItem("vision-engine:v1") ?? "{}").groups ?? []).reduce(
        (a, g) => a + g.sessionsDone,
        0,
      ),
    );
  const before = await sessions();
  await page.getByRole("button", { name: "سجّل جلسة" }).first().click();
  await page.waitForTimeout(400);
  if ((await sessions()) !== before + 1) fail("supervisor", "session did not register");
  await axe(page, "supervisor");
  ok("supervisor: recorded a session");

  // صاحب القرار
  await page.getByRole("button", { name: /تبديل الدور/ }).click();
  await page.getByRole("button", { name: /ادخل كصاحب قرار/ }).click();
  const month0 = await page.locator("nav[aria-label] >> text=/2026|2027/").first().innerText();
  await page.getByRole("button", { name: "تقدّم شهراً" }).click();
  await page.waitForTimeout(600);
  const month1 = await page.locator("nav[aria-label] >> text=/2026|2027/").first().innerText();
  if (month0 === month1) fail("decider", "month did not advance");
  const approve = page.getByRole("button", { name: "اعتمد" }).first();
  if (await approve.count()) await approve.click();
  await axe(page, "decider");
  await go("/vision/decision");
  await page.getByRole("tab", { name: "ماذا لو" }).click();
  await page.getByRole("button", { name: "اعتمد السيناريو" }).click();
  await page.waitForTimeout(400);
  if (!(await page.getByText(/اعتُمد:/).count())) fail("decider", "scenario not applied");
  ok("decider: advanced a month, approved a decision and a scenario");

  // البقاء بعد إعادة التحميل (في الجلسة نفسها؛ يختفي بإغلاق المتصفّح)
  await page.reload({ waitUntil: "load" });
  await settle(page);
  const saved = await page.evaluate(() =>
    JSON.parse(sessionStorage.getItem("vision-engine:v1") ?? "{}"),
  );
  if (!(saved.donations?.length >= 2 && saved.month >= 1)) fail("persistence", "state not kept");
  ok("state persists across reloads");
  await ctx.close();
}

await browser.close();
if (failures.length) {
  console.error(`\n✗ ${failures.length} failure(s):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\n✓ vision e2e passed");
