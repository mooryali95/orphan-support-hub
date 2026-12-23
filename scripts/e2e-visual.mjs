#!/usr/bin/env node
// لقطات الانحدار البصري (المرحلة الثالثة): المسارات الحقيقية الأساسية عند ٣٦٠
// و٣٩٠ و١٢٨٠ بكسل، بالعربية والإنجليزية، على ناتج البناء كما في الإنتاج:
//
//   npx vite build && npm run test:visual
//   npm run test:visual -- --update     # في CI وحده (scripts/visual-policy.mjs)
//
// تُقارَن كلّ لقطة بمرجعها في tests/visual/baselines بـ pixelmatch، وتفشل إن
// تجاوز الفرق VISUAL_MAX_DIFF (نسبة البكسلات، ٣٪ افتراضاً لتفاوت الخطوط بين
// الأجهزة). ويفشل كلّ مسار فيه تمريرٌ أفقي أو اتجاهٌ خاطئ أو خطأ JavaScript.
// Playwright وpngjs وpixelmatch تُثبَّت بـ `npm run e2e:deps` (بلا NODE_PATH).
// يشغّل خادمه بنفسه إن لم يجب BASE_URL (scripts/e2e-server.mjs)، ويفشل كلّ مسارٍ
// رُسم بلا أنماط. مصفوفة الأدوار الخمسة تُصوَّر بنظائر /try حين لا مفتاح.
// يصوّر كلّ مسارٍ فاتحاً وداكناً (اللقطة الداكنة تنتهي بـ .dark)، ومعها مسارات
// /try ما دام وضع التجربة قائماً، وشاشات الأدوار الحقيقية حين E2E_ROLES=1 بعد
// زرع حساباتها محلياً (node scripts/role-accounts.mjs --seed --verify).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { requireDeps } from "./e2e-deps.mjs";
import { roleSessions, seedSession, trialPages, trialRoleVisits } from "./e2e-pages.mjs";
import { STYLE_PROBE, ensureServer, unstyledReason } from "./e2e-server.mjs";
import { baselineAction, mayWriteBaselines } from "./visual-policy.mjs";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-visual", 25);

const deps = requireDeps(["playwright", "pngjs", "pixelmatch"]);
const { chromium } = deps.playwright;
const { PNG } = deps.pngjs;
const pixelmatch = deps.pixelmatch;

// القاعدة الحيّة لا تدخل في اللقطات: الخادم الذي يبدأ من هنا يجيب عنها بنسخةٍ ثابتة
// (scripts/visual-backend.mjs). وجولات الأدوار على قاعدتها المحلية.
if (process.env.E2E_ROLES !== "1") {
  process.env.VISUAL_BACKEND = "1";
  process.env.NODE_OPTIONS = `--import ${new URL("./visual-backend.mjs", import.meta.url).href}`;
}
const server = await ensureServer();
const BASE = server.base;
const UPDATE = process.argv.includes("--update");
if (UPDATE && !mayWriteBaselines())
  console.warn("visual: --update ignored outside CI; baselines come from the CI runner");
const MAX_DIFF = Number(process.env.VISUAL_MAX_DIFF ?? 0.03);
const DIR = "tests/visual/baselines";
const OUT = process.env.VISUAL_OUT ?? "visual-diff";
// VISUAL_SAVE_ALL=1 يحفظ كلّ لقطة فعلية في OUT/actual، فتُؤخذ المراجع من عدّاء CI نفسه
// (الخطوط تُرسم بفروق طفيفة بين البيئات، فالمرجع الصحيح ما يرسمه CI).
const SAVE_ALL = process.env.VISUAL_SAVE_ALL === "1";
// مسارات حقيقية لا تجريبية (لا /try) ولا تحتاج قاعدة بيانات حيّة.
const PAGES = (
  process.env.VISUAL_PAGES ?? "/,/how-it-works,/organizations,/legal/faq,/auth,/vision"
)
  .split(",")
  .filter(Boolean);
const WIDTHS = [360, 390, 1280];
const THEMES = ["light", "dark"];
const TRIAL = trialPages();
const ROLES = await roleSessions();
// زيارة = سياقٌ واحد (مجهول أو بجلسة دور) ومساراته.
const VISITS = [
  { role: null, paths: [...PAGES, ...TRIAL] },
  ...ROLES.map((r) => ({ role: r, paths: [r.path] })),
  ...trialRoleVisits().map((r) => ({ role: { key: r.key }, paths: [r.path] })),
];
const IGNORE = [/Failed to load resource/i, /net::ERR_/i];
// تجميد ما يتحرّك: المؤشّر والحركات والانتقالات، فلا تتذبذب اللقطة.
const FREEZE = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}`;

const failures = [];
const slug = (p) => (p === "/" ? "home" : p.slice(1).replaceAll("/", "_"));
const shotName = (path, role, lang, width, theme) =>
  `${role ? `role-${role.key}.` : ""}${slug(path)}.${lang}.${width}${theme === "dark" ? ".dark" : ""}.png`;
mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch();

for (const lang of ["ar", "en"])
  for (const width of WIDTHS)
    for (const theme of THEMES)
      for (const { role, paths } of VISITS) {
        const ctx = await browser.newContext({
          viewport: { width, height: width < 768 ? 800 : 900 },
          locale: lang,
          reducedMotion: "reduce",
          deviceScaleFactor: 1,
          colorScheme: theme,
        });
        if (role?.session) await seedSession(ctx, role);
        const host = new URL(BASE).hostname;
        await ctx.addCookies([
          { name: "kh_theme", value: theme, domain: host, path: "/" },
          { name: "kh_lang", value: lang, domain: host, path: "/" },
        ]);
        const page = withTimeouts(await ctx.newPage());
        let where = "";
        page.on("pageerror", (e) =>
          failures.push(`${where}: pageerror ${e.message.slice(0, 160)}`),
        );
        page.on("console", (m) => {
          if (m.type() === "error" && !IGNORE.some((r) => r.test(m.text())))
            failures.push(`${where}: console ${m.text().slice(0, 160)}`);
        });
        for (const path of paths) {
          where = `${theme} ${lang} ${width} ${role ? `${role.key} ` : ""}${path}`;
          const name = shotName(path, role, lang, width, theme);
          try {
            const res = await page.goto(BASE + path, { waitUntil: "load", timeout: 45000 });
            await settle(page);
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
            if (role && new URL(page.url()).pathname === "/auth")
              failures.push(`${where}: الجلسة لم تُقبل فأُعيد إلى /auth`);
            const unstyled = unstyledReason(await page.evaluate(STYLE_PROBE));
            if (unstyled) failures.push(`${where}: ${unstyled}`);
            if (m.over > 1) failures.push(`${where}: تمرير أفقي ${m.over}px`);
            const shot = await page.screenshot({ fullPage: false });
            const file = join(DIR, name);
            if (SAVE_ALL) {
              mkdirSync(join(OUT, "actual"), { recursive: true });
              writeFileSync(join(OUT, "actual", name), shot);
            }
            const action = baselineAction({ update: UPDATE, exists: existsSync(file) });
            if (action === "write") {
              writeFileSync(file, shot);
              console.log(`  + ${where}`);
              continue;
            }
            if (action === "missing") {
              if (!UPDATE)
                failures.push(
                  `${where}: no baseline; take it from the CI visual-baselines artifact`,
                );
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
              writeFileSync(join(OUT, name), shot);
              writeFileSync(join(OUT, name.replace(/\.png$/, ".diff.png")), PNG.sync.write(diff));
              failures.push(`${where}: فرق ${(ratio * 100).toFixed(2)}٪`);
            } else console.log(`  ✓ ${where} (${(ratio * 100).toFixed(2)}٪)`);
          } catch (e) {
            failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
          }
        }
        await ctx.close();
      }

await browser.close();
server.stop();
if (failures.length) {
  console.error(`\n✗ ${failures.length} انحدار بصري:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
const n = VISITS.reduce((k, v) => k + v.paths.length, 0);
console.log(`\n✓ اللقطات: ${n} مسارات × ${WIDTHS.length} عروض × ${THEMES.length} مظهران × لغتان`);
