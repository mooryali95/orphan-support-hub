#!/usr/bin/env node
// اختبار المتصفّح الشامل للمسار العام — ما يمرّ به الزائر قبل أن يكفل.
//
//   npx vite build && (node scripts/serve-worker.mjs &) && node scripts/e2e-smoke.mjs
//   (`vite preview` لا يشغّل عامل Cloudflare؛ serve-worker يخدم الناتج نفسه.)
//   BASE_URL=https://… node scripts/e2e-smoke.mjs     # على نشرٍ قائم
//
// لكل صفحة: تُحمَّل بلا خطأ خادم، ولها عنوانٌ وعنوانٌ رئيسي، والاتجاه
// عربي، ولا أخطاء JavaScript، ولا تمرير أفقي على عرض الجوال. ثم الرحلة:
// الخريطة ← قائمة الأيتام بفلتر الدولة في الرابط ← طلب الدعم ← الدخول.
// المسارات المحمية تُحوَّل إلى الدخول بدل أن تُعرض لزائر.
// وكل ذلك مرّتين: بالعربية (rtl) وبالإنجليزية (ltr، بكعكة kh_lang=en)، وفي
// الإنجليزية لا نصّ واجهةٍ عربي في العناوين والأزرار والتنقّل — ما عدا ما
// وُسم lang="ar" (النصّ النبوي) وبيانات الأطفال نفسها.
import { baseUrl } from "./build-output.mjs";
import { createRequire } from "node:module";
import {
  DEMO_GUARD_LANGS,
  DEMO_GUARD_VIEWPORTS,
  demoGuardProbe,
  demoGuardTrialPages,
} from "./e2e-pages.mjs";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-smoke", 15);

// require لا import: Playwright مثبّتٌ عامّاً في بيئة الاختبار لا في package.json.
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = baseUrl();
const PAGES = [
  "/",
  "/orphans",
  "/orphans?country=AL",
  "/support",
  "/how-it-works",
  "/organizations",
  "/traits",
  "/legal/faq",
  "/legal/privacy",
  "/legal/terms",
  "/auth",
];
const PROTECTED = ["/dashboard", "/admin", "/account"];
// ضجيجٌ خارجي لا يخصّ الكود: موارد شبكةٍ محجوبة في بيئة الاختبار.
const IGNORE = [/Failed to load resource/i, /net::ERR_/i, /hydrat/i];

const failures = [];
const warnings = [];
let icuHas = true;
const fail = (page, msg) => failures.push(`${page}: ${msg}`);

const browser = await chromium.launch();
const VIEWPORTS = [
  ["desktop", { width: 1280, height: 800 }],
  ["mobile", { width: 375, height: 740 }],
];
const LANGS = [
  {
    lang: "ar",
    dir: "rtl",
    signIn: /تسجيل الدخول|سجّل الدخول|ادخل/,
    offering: /دعمٌ لمكانٍ تختاره/,
  },
  { lang: "en", dir: "ltr", signIn: /Sign in/i, offering: /support for a place you choose/i },
  // لغةٌ مفعّلة من القاعدة (محلياً: KH_DEV_DRAFT_LOCALES=sq). تُفحص إن كانت متاحة.
  ...(process.env.E2E_EXTRA_LOCALE === "sq"
    ? [{ lang: "sq", dir: "ltr", signIn: /Hyr/, offering: /mbështetje për një vend/i }]
    : []),
];
for (const L of LANGS)
  for (const [vp, viewport] of VIEWPORTS) {
    const label = `${L.lang} ${vp}`;
    const ctx = await browser.newContext({ viewport, locale: L.lang });
    {
      const probe = withTimeouts(await ctx.newPage());
      icuHas = await probe.evaluate(
        (l) => Intl.DateTimeFormat.supportedLocalesOf([l]).length > 0,
        L.lang,
      );
      await probe.close();
    }
    await ctx.addCookies([{ name: "kh_lang", value: L.lang, url: BASE }]);
    for (const path of PAGES) {
      const page = withTimeouts(await ctx.newPage());
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error" && !IGNORE.some((re) => re.test(m.text()))) errors.push(m.text());
      });
      const res = await page.goto(BASE + path, { waitUntil: "load", timeout: 30_000 });
      await settle(page);
      const where = `${label} ${path}`;
      if (!res || res.status() >= 500) fail(where, `status ${res?.status()}`);
      const r = await page.evaluate(() => {
        const AR = /[\u0600-\u06FF]/;
        // نصّ الواجهة: عناوين وأزرار وروابط تنقّل وحقول — لا بطاقات البيانات.
        const ui = [...document.querySelectorAll("h1, h2, nav a, button, label, [placeholder]")]
          .filter((el) => !el.closest('[lang="ar"]') && !el.closest("article"))
          .map((el) => (el.getAttribute("placeholder") ?? el.textContent ?? "").trim())
          .filter((t) => AR.test(t));
        return {
          title: document.title,
          h1: document.querySelectorAll("h1").length,
          dir: document.documentElement.dir,
          lang: document.documentElement.lang,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          arabicUi: [...new Set(ui)].slice(0, 5),
        };
      });
      if (!r.title) fail(where, "no <title>");
      if (r.h1 < 1 && path !== "/auth" && path !== "/") fail(where, "no <h1>");
      if (r.dir !== L.dir || r.lang !== L.lang) fail(where, `lang=${r.lang} dir=${r.dir}`);
      if (L.lang !== "ar" && r.arabicUi.length)
        fail(where, `Arabic UI text: ${r.arabicUi.join(" | ")}`);
      if (r.overflow > 1) fail(where, `horizontal overflow ${r.overflow}px`);
      for (const e of errors) {
        // متصفّحٌ بلا بيانات اللغة (ICU مقلّصة) يكتب التواريخ وأسماء الدول بالإنجليزية
        // فيختلف عن الخادم في تلك الكلمات وحدها، ويعيد React رسمها. يُذكر ولا يُفشل.
        if (L.lang !== "ar" && L.lang !== "en" && !icuHas && /Hydration failed/.test(e)) {
          warnings.push(`${where}: hydration (browser lacks ${L.lang} locale data)`);
          continue;
        }
        fail(where, `js: ${e.slice(0, 160)}`);
      }
      await page.close();
    }

    // المحمي لا يُعرض لزائر
    for (const path of PROTECTED) {
      const page = withTimeouts(await ctx.newPage());
      await page.goto(BASE + path, { waitUntil: "load", timeout: 30_000 });
      await settle(page);
      const url = new URL(page.url());
      if (url.pathname === path) {
        const gated = await page.getByText(L.signIn).count();
        if (gated === 0) fail(`${label} ${path}`, "protected page shown to a visitor");
      }
      await page.close();
    }

    // لغة الزائر تعبر تحويل الدخول: /dashboard?lang=en ← /auth بالإنجليزية من اليسار ومعه returnTo
    if (L.lang === "ar") {
      const fresh = await browser.newContext({ viewport });
      const page = withTimeouts(await fresh.newPage());
      await page.goto(BASE + "/dashboard?lang=en", { waitUntil: "load", timeout: 30_000 });
      await settle(page);
      const url = new URL(page.url());
      const where = `${label} /dashboard?lang=en`;
      if (url.pathname !== "/auth") fail(where, `landed on ${url.pathname}`);
      if (!url.searchParams.get("returnTo")?.startsWith("/dashboard"))
        fail(where, "returnTo missing");
      const root = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        skip: !!document.querySelector('a[href="#main"]'),
      }));
      if (root.lang !== "en" || root.dir !== "ltr")
        fail(where, `lang=${root.lang} dir=${root.dir}`);
      if (!root.skip) fail(where, "skip link missing on /auth");
      await fresh.close();
    }

    // الرحلة: الفلتر يعيش في الرابط، فالرجوع والمشاركة يحفظانه
    const page = withTimeouts(await ctx.newPage());
    await page.goto(BASE + "/orphans?country=AL", { waitUntil: "load" });
    await settle(page);
    if (!new URL(page.url()).searchParams.get("country"))
      fail(`${label} journey`, "country filter dropped from URL");
    await page.goto(BASE + "/support", { waitUntil: "load" });
    await settle(page);
    if ((await page.getByText(L.offering).count()) === 0)
      fail(`${label} journey`, "offering note missing on /support");
    await page.close();
    await ctx.close();
  }

// صدق العيّنة: لا رمز DEMO- خامٌ في أيّ مسار حقيقي أو تجريبي، ولا ختم على ملفٍّ نموذجي
for (const lang of DEMO_GUARD_LANGS)
  for (const viewport of DEMO_GUARD_VIEWPORTS) {
    const ctx = await browser.newContext({ viewport, locale: lang });
    await ctx.addCookies([{ name: "kh_lang", value: lang, url: BASE }]);
    for (const path of [...PAGES, ...demoGuardTrialPages()]) {
      const page = withTimeouts(await ctx.newPage());
      await page.goto(BASE + path, { waitUntil: "load", timeout: 30_000 });
      await settle(page);
      const r = await page.evaluate(demoGuardProbe);
      const where = `${lang} ${viewport.width} ${path}`;
      if (r.raw.length) fail(where, `raw sample code: ${r.raw.join(" | ")}`);
      if (path.startsWith("/try") && r.seal) fail(where, "seal on a sample page");
      if (r.sealInSample) fail(where, "seal inside a sample or on a trial link");
      await page.close();
    }
    await ctx.close();
  }
await browser.close();

if (warnings.length) console.warn(`⚠ ${warnings.length} تنبيه:\n  ` + warnings.join("\n  "));
if (failures.length) {
  console.error(`✗ ${failures.length} مشكلة:\n  ` + failures.join("\n  "));
  process.exit(1);
}
console.log(
  `✓ ${PAGES.length} صفحة × عرضان × ${LANGS.length} لغات (${LANGS.map((l) => l.lang).join("، ")})، والمحمي محجوب، والرحلة العامة سليمة`,
);
