#!/usr/bin/env node
// فحص الوصول والتباين (axe-core، WCAG 2.1 A/AA) على المسارات الحقيقية الأساسية،
// في أربعة مظاهر: فاتح، وداكن (كعكة kh_theme)، وتباينٍ عالٍ (prefers-contrast:
// more)، وألوانٍ قسرية (forced-colors). يعمل على ناتج البناء كما في الإنتاج:
//
//   npx vite build && (node scripts/serve-worker.mjs &) && npm run test:a11y
//   BASE_URL=https://… node scripts/e2e-a11y.mjs     # على نشرٍ قائم
//
// يفشل على المخالفات الخطيرة والحرجة (serious, critical)؛ الأخفّ تُطبع تنبيهاً.
// Playwright وaxe-core خارج package.json كما في e2e-vision (NODE_PATH في CI).
import { baseUrl } from "./build-output.mjs";
import { axeSource, requireDeps } from "./e2e-deps.mjs";
import { checkOneH1, ONE_H1_PAGES, roleSessions, seedSession, trialPages } from "./e2e-pages.mjs";
import { settle as settleLoaded, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-a11y", 25);

// غياب playwright أو axe-core يُنهي الفحص برمز 2، فلا يمرّ CI دون فحص.
const { playwright } = requireDeps(["playwright", "axe-core"]);
const { chromium } = playwright;
const axeSrc = axeSource();

const BASE = baseUrl();
// مسارات حقيقية لا تجريبية (لا /try): الواجهة العامة والدخول والرؤية والقاعة.
const PAGES = (
  process.env.A11Y_PAGES ??
  "/,/orphans,/how-it-works,/support,/organizations,/legal/faq,/legal/privacy,/legal/terms,/auth,/vision,/hall"
)
  .split(",")
  .filter(Boolean);
const MODES = [
  { name: "light", theme: "light", media: {} },
  { name: "dark", theme: "dark", media: { colorScheme: "dark" } },
  { name: "contrast", theme: "light", media: { contrast: "more" } },
  // الألوان القسرية: النظام يفرض ألوان النصّ والخلفية، وaxe يقيس الألوان المؤلَّفة
  // لا المفروضة فيخطئ في التباين؛ فتُفحص هنا البنية والأسماء والتركيز وحدها.
  {
    name: "forced",
    theme: "light",
    media: { contrast: "more", forcedColors: "active" },
    skip: ["color-contrast"],
  },
];
// ومعها مسارات /try ما دام وضع التجربة قائماً، وشاشات الأدوار حين E2E_ROLES=1.
const TRIAL = trialPages();
const ROLES = await roleSessions();
const VISITS = [
  {
    role: null,
    paths: [
      ...new Set([
        ...PAGES,
        ...TRIAL,
        // «أثري» التجربة بأنواع العطاء الثلاثة ومرشّح سجلّ الأثر (لا لقطة مرئية لها)
        ...(TRIAL.length ? ["/try/impact", "/try/board"] : []),
        ...ONE_H1_PAGES.filter((p) => !p.startsWith("/try") || TRIAL.length),
      ]),
    ],
  },
  ...ROLES.map((r) => ({ role: r, paths: [r.path] })),
];
/**
 * «لوحة الانتظار» بلوحة المفاتيح وحدها (`docs/design/waiting-board.ar.md` 10): Tab يدخل الطبقة
 * على عقدةٍ واحدة، Enter ينزل درجةً ويعلن مكانه ويكتب الدولة في الرابط، Escape يصعد، Home يعود
 * للكلّ ويمسح الدولة. يُرجع قائمة الأعطال.
 */
async function boardKeys(page, where) {
  const bad = [];
  const say = () => page.locator("[data-board] p[aria-live=polite].sr-only").innerText();
  const stops = await page.locator('[role="application"] button[tabindex="0"]').count();
  if (stops !== 1) return [`${where}: board overlay has ${stops} tab stops, not one`];
  await page.locator('[role="application"] button[tabindex="0"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  const down = await say();
  if (!down.trim()) bad.push(`${where}: Enter announced nothing`);
  const inside = await page.evaluate(
    () => !!document.activeElement?.closest('[role="application"]'),
  );
  if (!inside) bad.push(`${where}: focus left the board after Enter`);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  if (!/[?&]c=[A-Z]{2}/.test(page.url())) bad.push(`${where}: a country is not in the link`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
  if ((await say()) === down) bad.push(`${where}: Escape announced nothing new`);
  await page.keyboard.press("Home");
  await page.waitForTimeout(700);
  if (/[?&]c=/.test(page.url())) bad.push(`${where}: Home kept the country in the link`);
  return bad;
}

/** ينتظر document.fonts.ready ثم إطار رسمٍ واحد، فيقيس axe الألوان النهائية. */
async function settle(page) {
  await page.evaluate(async () => {
    await document.fonts?.ready;
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  });
}
const BLOCKING = new Set(["serious", "critical"]);

const failures = [];
const warnings = [];
const browser = await chromium.launch();

for (const mode of MODES)
  for (const lang of ["ar", "en"])
    for (const { role, paths } of VISITS) {
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        locale: lang,
        reducedMotion: "reduce",
        // لحقن axe وحده: سياسة الإنتاج تمنع السكربت المضمَّن بلا nonce.
        bypassCSP: true,
        ...mode.media,
      });
      if (role) await seedSession(ctx, role);
      const host = new URL(BASE).hostname;
      await ctx.addCookies([
        { name: "kh_theme", value: mode.theme, domain: host, path: "/" },
        { name: "kh_lang", value: lang, domain: host, path: "/" },
      ]);
      const page = withTimeouts(await ctx.newPage());
      for (const path of paths) {
        const where = `${mode.name} ${lang} ${role ? `${role.key} ` : ""}${path}`;
        try {
          const res = await page.goto(BASE + path, { waitUntil: "load", timeout: 45000 });
          await settleLoaded(page);
          if (!res || res.status() >= 500) {
            failures.push(`${where}: HTTP ${res?.status()}`);
            continue;
          }
          // بعد انتهاء حركات الظهور: axe يقيس التباين على الشفافية الوسيطة فيخطئ.
          await page.waitForTimeout(1200);
          // ثم الخطوط والترطيب: قبلها قد تُقاس ألوانٌ وسيطة (#9e9eff على أبيض في الداكن).
          await settle(page);
          const h1 = await checkOneH1(page, where);
          if (h1) failures.push(h1);
          if (path === "/try/board" && mode.name === "light") {
            await page.waitForSelector('[role="application"] button', { timeout: 15000 });
            failures.push(...(await boardKeys(page, where)));
            await page.goto(BASE + path, { waitUntil: "load", timeout: 45000 });
            await settleLoaded(page);
            // the reload keeps the scroll: back to the top, as every other page is measured
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.waitForTimeout(1200);
          }
          // لوح شعار الندوة أبيض في كل مظهر (forced-color-adjust: none)، وله إطارٌ في الألوان القسرية
          const plates = await page.evaluate(() =>
            [...document.querySelectorAll("[data-owner-plate]")]
              .filter((el) => el.getClientRects().length > 0)
              .map((el) => {
                const s = getComputedStyle(el);
                return {
                  bg: s.backgroundColor,
                  outline: s.outlineStyle,
                  adjust: s.forcedColorAdjust,
                };
              }),
          );
          for (const p of plates) {
            if (p.bg !== "rgb(255, 255, 255)")
              failures.push(`${where}: owner plate background ${p.bg}, not white`);
            if (mode.name === "forced" && p.outline !== "solid")
              failures.push(`${where}: owner plate has no CanvasText outline under forced colors`);
          }
          await page.addScriptTag({ content: axeSrc });
          const v = await page.evaluate(
            async (skip) =>
              // eslint-disable-next-line no-undef
              (
                await axe.run(document, {
                  runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
                  preload: false,
                  rules: Object.fromEntries(skip.map((id) => [id, { enabled: false }])),
                })
              ).violations.map((x) => ({
                id: x.id,
                impact: x.impact,
                n: x.nodes.length,
                target: String(x.nodes[0]?.target ?? ""),
                summary: (x.nodes[0]?.failureSummary ?? "").split("\n").slice(1, 2).join(" "),
              })),
            mode.skip ?? [],
          );
          for (const x of v) {
            const line = `${where}: ${x.id}[${x.impact}](${x.n}) ${x.target} ${x.summary}`;
            (BLOCKING.has(x.impact) ? failures : warnings).push(line);
          }
          console.log(`  ${v.some((x) => BLOCKING.has(x.impact)) ? "✗" : "✓"} ${where}`);
        } catch (e) {
          failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
        }
      }
      await ctx.close();
    }

await browser.close();
for (const w of warnings) console.warn(`! ${w}`);
if (failures.length) {
  console.error(`\n✗ ${failures.length} مخالفة وصولٍ خطيرة:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(
  `\n✓ الوصول والتباين: ${PAGES.length + TRIAL.length + ROLES.length} مسارات × ${MODES.length} مظاهر × لغتان`,
);
