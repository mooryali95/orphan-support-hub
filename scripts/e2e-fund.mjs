#!/usr/bin/env node
// جولة متصفّح على لوحات الصرف (docs/design/fund-levels.ar.md): تبويب «التحويلات» في الإدارة
// (FundAllocationsAdmin وFundLedgerTools مع معاينة استيرادٍ صالحة وملفٍّ بعمودٍ زائد يُرفض)،
// و«تخصيص الدعم» المطويّ في /country-data لعضو فريق، و«أين ذهب دعمك» (FundTrail) في «أثري»
// للكافل المزروع وفي /try/impact. لكلّ صفحة: العربية والإنجليزية، العرضان 360 و1280، axe بلا
// serious/critical (مع wcag22aa)، h1 واحد، بلا تمريرٍ أفقي، حلقة تركيزٍ ظاهرة عند كلّ Tab،
// ورسالة خطأ حين يفشل الخادم. بلا لقطاتٍ مرجعية.
//
//   npm run seed:roles   # على Supabase محلي (supabase start)
//   E2E_ROLES=1 SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… node scripts/e2e-fund.mjs
//
// بلا E2E_ROLES=1 تُمشى /try/impact وحدها.
import { baseUrl } from "./build-output.mjs";
import { axeSource, requireDeps } from "./e2e-deps.mjs";
import { checkOneH1, roleSessions, seedSession } from "./e2e-pages.mjs";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-fund", 25);

const { playwright } = requireDeps(["playwright", "axe-core"]);
const axeSrc = axeSource();
const BASE = baseUrl();
const VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 1280, height: 800 },
];
const LANGS = ["ar", "en"];
const BLOCKING = new Set(["serious", "critical"]);

/** ملفّ بالأعمدة الثابتة وحدها: معاينته تعيد رمز كلّ صفّ (المصدر قد لا يوجد، وهذا رمزٌ لا رفض). */
export const VALID_CSV =
  "source_ref,place,method,amount,currency,date,proof_ref,description\n" +
  "G-000000,Colombo,cash,10,USD,2026-12-01,,e2e\n";
/** عمودٌ زائد (اسم طفل مثلاً) يرفض الملفّ كلّه. */
export const EXTRA_COLUMN_CSV =
  "source_ref,place,method,amount,currency,date,proof_ref,description,child_name\n" +
  "G-000000,Colombo,cash,10,USD,2026-12-01,,e2e,x\n";
const BAD_HEADER = /عمود|column/i;

async function audit(page, where, failures, warnings) {
  await page.evaluate(async () => {
    await document.fonts?.ready;
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  });
  const h1 = await checkOneH1(page, where);
  if (h1) failures.push(h1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  if (overflow > 1) failures.push(`${where}: horizontal page scroll of ${overflow}px`);
  // axe reads targets where they sit now: after a scroll to the bottom, footer links pass under the
  // sticky header and read as obscured (target-size), which depends on the scroll offset, not the
  // page. Measure from the top like the other walks.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.addScriptTag({ content: axeSrc });
  const v = await page.evaluate(async () =>
    (
      await axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        preload: false,
      })
    ).violations.map((x) => ({
      id: x.id,
      impact: x.impact,
      n: x.nodes.length,
      target: String(x.nodes[0]?.target ?? ""),
    })),
  );
  for (const x of v)
    (BLOCKING.has(x.impact) ? failures : warnings).push(
      `${where}: ${x.id}[${x.impact}](${x.n}) ${x.target}`,
    );
}

/** يبدأ Tab من أوّل اللوحة، فيمرّ بعناصرها هي لا برأس الصفحة وحده. */
async function walkFocus(page, where, failures, from, steps = 40) {
  await page.evaluate((sel) => {
    document.activeElement?.blur?.();
    const el = sel && document.querySelector(sel);
    if (el) {
      el.setAttribute("tabindex", "-1");
      el.focus({ preventScroll: true });
      el.removeAttribute("tabindex");
    }
  }, from ?? null);
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const ring =
        (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) ||
        (s.boxShadow && s.boxShadow !== "none");
      const r = el.getBoundingClientRect();
      return {
        ring,
        visible: r.width > 0 && r.height > 0,
        tag: el.tagName.toLowerCase(),
        name: (el.getAttribute("aria-label") || el.textContent || el.id || "").trim().slice(0, 40),
      };
    });
    if (!f) continue;
    if (!f.visible) failures.push(`${where}: Tab ${i + 1} lands on a hidden ${f.tag} "${f.name}"`);
    else if (!f.ring)
      failures.push(`${where}: Tab ${i + 1} ${f.tag} "${f.name}" has no focus ring`);
  }
}

/** يرفع ملفّاً إلى لوحة الاستيراد ويضغط «معاينة»، ثم ينتظر حالتها أو تنبيهها. */
async function previewCsv(page, csv) {
  const panel = page.locator("[data-fund-import]").first();
  await panel.locator("input[type=file]").setInputFiles({
    name: "ledger.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  // حقل الدولة نصّيٌّ للإدارة، وقائمةٌ للفريق.
  const code = panel.locator("input:not([type=file])");
  if (await code.count()) await code.first().fill("LK");
  await panel.getByRole("button", { name: /^(عاين|Preview)$/ }).click();
  await panel.locator("[role=status], [role=alert]").first().waitFor({ timeout: 30000 });
  return panel;
}

async function exerciseImport(page, where, failures, warnings) {
  try {
    let panel = await previewCsv(page, VALID_CSV);
    if (await panel.locator("[role=alert]").count())
      failures.push(`${where}: a valid CSV was refused: ${await panel.innerText()}`);
    else if (!(await panel.locator("[data-import-row]").count()))
      failures.push(`${where}: preview lists no row`);
    await audit(page, `${where} (preview)`, failures, warnings);
    panel = await previewCsv(page, EXTRA_COLUMN_CSV);
    const alert = panel.locator("[role=alert]");
    if (!(await alert.count())) failures.push(`${where}: an extra column was not refused`);
    else if (!BAD_HEADER.test(await alert.first().innerText()))
      failures.push(`${where}: the refusal does not say why: ${await alert.first().innerText()}`);
    if (await panel.locator("[data-import-row]").count())
      failures.push(`${where}: a refused file still lists rows`);
  } catch (e) {
    failures.push(`${where}: import ${String(e.message).slice(0, 160)}`);
  }
}

/** يفشل كلّ دالة خادم من الآن: يُستعمل بعد تحميل الصفحة، فتفشل قراءات اللوحة وحدها. */
const failServer = (page) =>
  page.route("**/_serverFn/**", (r) => r.fulfill({ status: 500, body: "{}" }));

const sessions = await roleSessions();
const pick = (k) => sessions.find((r) => r.key === k);
const admin = pick("admin");
const team = pick("lk_data_entry");
const sponsor = pick("sponsor");

const failures = [];
const warnings = [];
const walked = [];
const browser = await playwright.chromium.launch();

async function context(lang, vp) {
  const ctx = await browser.newContext({
    viewport: vp,
    locale: lang,
    reducedMotion: "reduce",
    bypassCSP: true,
  });
  await ctx.addCookies([
    { name: "kh_lang", value: lang, domain: new URL(BASE).hostname, path: "/" },
  ]);
  const page = withTimeouts(await ctx.newPage());
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));
  return { ctx, page, errors };
}

for (const lang of LANGS)
  for (const vp of VIEWPORTS) {
    const tag = `${lang} ${vp.width}`;

    // 1) /try/impact: عيّنة «أين ذهب دعمك» حين تكون للزائر تعهّدات (وإلا لا تظهر اللوحة).
    {
      const { ctx, page, errors } = await context(lang, vp);
      const where = `${tag} /try/impact`;
      try {
        await page.goto(`${BASE}/try/impact`, { waitUntil: "load", timeout: 45000 });
        await settle(page, "h1");
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const trail = page.locator("[data-fund-trail]");
        const shown = await trail
          .waitFor({ state: "attached", timeout: 8000 })
          .then(() => true)
          .catch(() => false);
        if (shown) {
          if (!(await trail.locator("h2#fund-trail").count()))
            failures.push(`${where}: FundTrail has no h2 heading`);
          if ((await trail.getAttribute("data-sample")) === null)
            failures.push(`${where}: trial FundTrail is not marked as a sample`);
          if (!(await trail.locator("[data-trail-kind] h3").count()))
            failures.push(`${where}: FundTrail has no kind heading`);
        } else warnings.push(`${where}: no trial pledge yet, FundTrail is hidden by design`);
        await audit(page, where, failures, warnings);
        await walkFocus(page, where, failures, shown ? "[data-fund-trail]" : null, 20);
        walked.push(where);
      } catch (e) {
        failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
      }
      for (const e of errors) failures.push(`${where}: page error ${e}`);
      await ctx.close();
    }

    // 2) تبويب «التحويلات» بجلسة المشرف (aal2).
    if (admin) {
      const { ctx, page, errors } = await context(lang, vp);
      await seedSession(ctx, admin);
      const where = `${tag} /admin?tab=transfers`;
      try {
        await page.goto(`${BASE}/admin?tab=transfers`, { waitUntil: "load", timeout: 60000 });
        await settle(page, "h1");
        const alloc = page.locator("[data-fund-allocations]");
        await alloc.waitFor({ state: "attached", timeout: 30000 });
        if ((await alloc.locator("h2#fund-allocations").count()) !== 1)
          failures.push(`${where}: FundAllocationsAdmin has no h2`);
        if (await alloc.locator("[role=alert]").count())
          failures.push(`${where}: FundAllocationsAdmin shows a read failure`);
        // الأدوات تُحمَّل قرب إطار العرض (NearView).
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const tools = page.locator("[data-fund-ledger-tools]");
        await tools.waitFor({ state: "attached", timeout: 30000 });
        for (const sel of ["[data-fund-import] h2", "[data-fund-report] h2"])
          if (!(await tools.locator(sel).count())) failures.push(`${where}: missing ${sel}`);
        await audit(page, where, failures, warnings);
        await exerciseImport(page, where, failures, warnings);
        await walkFocus(page, `${where} allocations`, failures, "[data-fund-allocations]", 30);
        await walkFocus(page, `${where} ledger`, failures, "[data-fund-ledger-tools]", 20);
        walked.push(where);
      } catch (e) {
        failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
      }
      // حالة الخطأ: الصفحة محمَّلة على تبويبٍ آخر، ثم تفشل دوال الخادم ويُفتح «التحويلات»
      // بالتنقّل داخل التطبيق، فتقول اللوحة «تعذّر» مع إعادة المحاولة لا «لا شيء».
      try {
        await page.goto(`${BASE}/admin?tab=report`, { waitUntil: "load", timeout: 60000 });
        await settle(page, "h1");
        await failServer(page);
        const moved = await page.evaluate(() => {
          const a = document.querySelector('a[href*="tab=transfers"]');
          if (a instanceof HTMLElement) a.click();
          return !!a;
        });
        if (!moved) {
          await page.unroute("**/_serverFn/**");
          await page.goto(`${BASE}/admin?tab=transfers`, { waitUntil: "load" });
          await settle(page, "h1");
          await failServer(page);
          await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        }
        const said = await page
          .locator("[data-fund-allocations] [role=alert]")
          .first()
          .waitFor({ state: "visible", timeout: 45000 })
          .then(() => true)
          .catch(() => false);
        if (!said) failures.push(`${where}: no error message when the server fails`);
        else await audit(page, `${where} (server failed)`, failures, warnings);
        await page.unroute("**/_serverFn/**");
        walked.push(`${where} (server failed)`);
      } catch (e) {
        failures.push(`${where} error state: ${String(e.message).slice(0, 160)}`);
      }
      for (const e of errors) failures.push(`${where}: page error ${e}`);
      await ctx.close();
    }

    // 3) /country-data: «تخصيص الدعم» المطويّ لمُدخل بيانات سريلانكا.
    if (team) {
      const { ctx, page, errors } = await context(lang, vp);
      await seedSession(ctx, team);
      const where = `${tag} /country-data`;
      try {
        await page.goto(`${BASE}/country-data`, { waitUntil: "load", timeout: 60000 });
        await settle(page, "h1");
        const fold = page.locator("summary").filter({ hasText: /تخصيص الدعم|Support allocations/ });
        await fold.first().waitFor({ state: "attached", timeout: 30000 });
        await fold.first().click();
        const tools = page.locator("[data-fund-ledger-tools]");
        await tools.waitFor({ state: "attached", timeout: 30000 });
        if (!(await tools.locator("[data-fund-import] select").count()))
          failures.push(`${where}: the team import has no country list`);
        if (await tools.locator("[data-fund-report]").count())
          failures.push(`${where}: data entry sees the supervisor report`);
        await audit(page, where, failures, warnings);
        await exerciseImport(page, where, failures, warnings);
        await walkFocus(page, where, failures, "[data-fund-ledger-tools]", 12);
        // حالة الخطأ: معاينةٌ صالحة والخادم معطّل تقول «تعذّر» بتنبيه.
        await failServer(page);
        const panel = await previewCsv(page, VALID_CSV);
        if (!(await panel.locator("[role=alert]").count()))
          failures.push(`${where}: no error message when the import server fails`);
        await page.unroute("**/_serverFn/**");
        walked.push(where);
      } catch (e) {
        failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
      }
      for (const e of errors) failures.push(`${where}: page error ${e}`);
      await ctx.close();
    }

    // 4) «أثري» للكافل المزروع: «أين ذهب دعمك» يظهر حين له صرفٌ معتمد (وإلا يغيب عن قصد).
    if (sponsor) {
      const { ctx, page, errors } = await context(lang, vp);
      await seedSession(ctx, sponsor);
      const where = `${tag} /dashboard`;
      try {
        await page.goto(`${BASE}/dashboard`, { waitUntil: "load", timeout: 60000 });
        await settle(page, "h1");
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const trail = page.locator("[data-fund-trail]");
        const shown = await trail
          .waitFor({ state: "attached", timeout: 8000 })
          .then(() => true)
          .catch(() => false);
        if (shown) {
          if (!(await trail.locator("h2#fund-trail").count()))
            failures.push(`${where}: FundTrail has no h2 heading`);
          if ((await trail.getAttribute("data-sample")) !== null)
            failures.push(`${where}: real FundTrail is marked as a sample`);
        } else warnings.push(`${where}: the seeded sponsor has no approved allocation`);
        await audit(page, where, failures, warnings);
        await walkFocus(page, where, failures, shown ? "[data-fund-trail]" : null, 20);
        walked.push(where);
      } catch (e) {
        failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
      }
      for (const e of errors) failures.push(`${where}: page error ${e}`);
      await ctx.close();
    }
  }

await browser.close();
for (const w of warnings) console.warn(`! ${w}`);
for (const w of walked) console.log(`  ✓ ${w}`);
if (!admin) console.log("  (E2E_ROLES=1 غير مضبوط: شاشات الإدارة والفريق والكافل لم تُمشَ)");
if (failures.length) {
  console.error(`\n✗ ${failures.length} مشكلة في جولة لوحات الصرف:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`\n✓ جولة لوحات الصرف: ${walked.length} زيارة`);
