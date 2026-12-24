#!/usr/bin/env node
// جولة متصفّح على مركز التواصل: صفحة /contact العامة، وتبويب «الجهات» (TicketQueue
// وSavedReplies وContactCenter وDataRights وSegmentBuilder وCampaignTemplates
// وCampaignManager وJourneyManager وCommsAnalytics) وتبويب «جاهزية الإطلاق»
// (LaunchReadiness وEmailAuthChecks) بجلسة المشرف المزروعة.
// Browser walk of the contact center: Arabic and English, widths 360 and 1280,
// axe-core (WCAG 2.1 A/AA, serious and critical fail), one h1, no horizontal
// page scroll, a visible focus ring on every Tab stop, and the error state when
// the server is unreachable. No visual baselines.
//
//   npm run seed:roles   # على Supabase محلي (supabase start)
//   VITE_SUPABASE_URL=… bun run build && node scripts/serve-worker.mjs &
//   E2E_ROLES=1 SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… node scripts/e2e-contact-center.mjs
//
// بلا E2E_ROLES=1 تُمشى /contact وحدها. مع SUPABASE_SERVICE_ROLE_KEY تُزرع رسالة
// نموذجٍ واحدة (بريد ‎@e2e.invalid) ليظهر طابور التذاكر وبطاقة الجهة غير فارغين.
import { createHash } from "node:crypto";

import { baseUrl } from "./build-output.mjs";
import { axeSource, requireDeps } from "./e2e-deps.mjs";
import { checkOneH1, roleSessions, seedSession } from "./e2e-pages.mjs";
import { assertLocalTarget } from "./role-accounts.mjs";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-contact-center", 25);

const { playwright } = requireDeps(["playwright", "axe-core"]);
const axeSrc = axeSource();
const BASE = baseUrl();
const VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 1280, height: 800 },
];
const LANGS = ["ar", "en"];
const BLOCKING = new Set(["serious", "critical"]);
const SEED_EMAIL = "cc-walk@e2e.invalid";

/** كلّ لوحةٍ في تبويب «الجهات» يجب أن تظهر وتستقرّ: لا تحميل باقٍ ولا تعذّر. */
export const CONTACT_PANELS = [
  ["TicketQueue", "[data-ticket-queue]"],
  ["TicketQueue filters", "[data-ticket-filters]"],
  ["SavedReplies", "[data-saved-replies]"],
  ["SegmentBuilder", "[data-segment-builder]"],
  ["CampaignTemplates", "[data-campaign-templates]"],
  ["CampaignManager", "[data-campaigns]"],
  ["JourneyManager", "[data-journeys]"],
  ["CommsAnalytics", "[data-comms-analytics]"],
];
/** صفٌّ لا يرد إلا في ردّ getLaunchReadiness، فتُفشَل هذه الدالة وحدها. */
export const READINESS_MARKER = "comms_captcha_site_key";

/** ينتظر كلّ لوحة حتى تستقرّ، ويفشل إن غابت أو بقيت تحمّل أو قالت «تعذّر». */
async function settlePanels(page, where, failures) {
  for (const [name, sel] of CONTACT_PANELS) {
    const panel = page.locator(sel).first();
    try {
      await panel.waitFor({ state: "attached", timeout: 30000 });
      await panel.scrollIntoViewIfNeeded();
      await page.waitForFunction(
        (s) => !document.querySelector(s)?.querySelector('[data-panel-state="loading"]'),
        sel,
        { timeout: 30000 },
      );
      if (await panel.locator('[data-panel-state="error"]').count())
        failures.push(`${where}: ${name} shows a read failure`);
    } catch (e) {
      failures.push(`${where}: ${name} did not settle (${String(e.message).slice(0, 80)})`);
    }
  }
}

/** يجرّب مرشّحات الطابور، ثم عرض الحماية إن كان المشرف مسؤول حماية. */
async function exerciseQueue(page, where, failures, warnings) {
  const filters = page.locator("[data-ticket-filters]");
  const selects = filters.locator("select");
  if ((await selects.count()) < 3) return void failures.push(`${where}: ticket filters missing`);
  await selects.nth(1).selectOption("resolved");
  await filters.locator("input[type=checkbox]").check();
  await audit(page, `${where} (filtered)`, failures, warnings);
  const clear = filters.getByRole("button");
  if (await clear.count()) await clear.first().click();
  else failures.push(`${where}: no clear button after filtering`);
  const safe = page
    .locator("[data-ticket-queue] [role=group] button")
    .filter({ hasText: /حماية الطفل|Safeguarding/ });
  if (await safe.count()) {
    await safe.first().click();
    await settle(page);
    await audit(page, `${where} (safeguarding view)`, failures, warnings);
  } else warnings.push(`${where}: admin is not a safeguarding officer; that view was not walked`);
}

// roleSessions ترفع جلسة الإدارة إلى aal2 (stepUp في e2e-pages.mjs).
const admin = (await roleSessions()).find((r) => r.key === "admin");

/** رسالة نموذجٍ واحدة لدور الخدمة، فلا يكون الطابور فارغاً دائماً. */
async function seedTicket(env = process.env) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return false;
  assertLocalTarget(url, env);
  const res = await fetch(`${url}/rest/v1/rpc/public_contact_submit`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      _email: SEED_EMAIL,
      _category: "general",
      _country: "LK",
      _subject: "e2e walk",
      _body: "A message seeded by the contact center browser walk.",
      _locale: "en",
      _ip_hash: createHash("sha256").update(`e2e-walk-${Date.now()}`).digest("hex"),
    }),
  });
  // 429 بعد عدّة جولات: الرسائل السابقة تكفي.
  return res.ok || res.status === 429;
}

/**
 * ينتظر حتى يجهز نموذج /contact، أو يقول إنه مغلقٌ لغير المسجّلين (لا مفتاح لفحص الإنسان)، أو إنه تعذّر
 * (المهلة في الصفحة 15 ثانية).
 */
async function settleContact(page) {
  await page.waitForFunction(
    () =>
      !!document.querySelector("main form button[type=submit]:not([disabled])") ||
      !!document.querySelector("main [data-contact-closed]") ||
      !!document.querySelector("main [role=alert]") ||
      !!document.querySelector("main > p[role=status]") ||
      /تعذّر|could not|failed/i.test(document.querySelector("main")?.innerText ?? ""),
    null,
    { timeout: 25000 },
  );
}

/** يقيس ما يلزم في الصفحة: فيضٌ أفقي، ومخالفات axe. */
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
  await page.addScriptTag({ content: axeSrc });
  const v = await page.evaluate(async () =>
    (
      await axe.run(document, {
        runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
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

/** يضغط Tab حتى `steps` مرّة، ويطلب لكلّ عنصرٍ مركَّز حلقةً أو ظلاً ظاهراً. */
async function walkFocus(page, where, failures, steps = 160) {
  await page.evaluate(() => document.activeElement?.blur?.());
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

const failures = [];
const warnings = [];
const walked = [];
const seeded = admin ? await seedTicket() : false;
const browser = await playwright.chromium.launch();

for (const lang of LANGS)
  for (const vp of VIEWPORTS) {
    const tag = `${lang} ${vp.width}`;
    const ctx = await browser.newContext({
      viewport: vp,
      locale: lang,
      reducedMotion: "reduce",
      bypassCSP: true,
    });
    const host = new URL(BASE).hostname;
    await ctx.addCookies([{ name: "kh_lang", value: lang, domain: host, path: "/" }]);
    const page = withTimeouts(await ctx.newPage());
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));

    // 1) /contact كما يصل، ثم بخادمٍ معطّل: لا يبقى النموذج معلّقاً بزرٍّ معطّل بلا سبب.
    try {
      // لا networkidle: طلب التجهيز قد يبقى معلّقاً بلا Supabase؛ ننتظر أن يحسم النموذج حاله.
      await page.goto(`${BASE}/contact`, { waitUntil: "load", timeout: 45000 });
      await settleContact(page);
      const dir = await page.evaluate(() => document.documentElement.dir);
      if (dir !== (lang === "ar" ? "rtl" : "ltr")) failures.push(`${tag} /contact: dir=${dir}`);
      const closed = page.locator("main [data-contact-closed]");
      if ((await closed.count()) && !(await closed.locator('a[href^="/auth"]').count()))
        failures.push(`${tag} /contact: closed to visitors with no way in`);
      await audit(page, `${tag} /contact`, failures, warnings);
      await walkFocus(page, `${tag} /contact`, failures, 20);
      await page.route("**/api/comms/contact", (r) => r.fulfill({ status: 500, body: "x" }));
      await page.reload({ waitUntil: "load" });
      await settleContact(page);
      const status = await page.locator("main [role=status], main [role=alert]").count();
      if (!status) failures.push(`${tag} /contact: no message when the form setup fails`);
      await page.unroute("**/api/comms/contact");
      walked.push(`${tag} /contact`);
    } catch (e) {
      failures.push(`${tag} /contact: ${String(e.message).slice(0, 160)}`);
    }

    // 2) شاشات الإدارة بجلسة المشرف.
    if (admin) {
      await seedSession(ctx, admin);
      for (const tab of ["contacts", "golive"]) {
        const where = `${tag} /admin?tab=${tab}`;
        try {
          await page.goto(`${BASE}/admin?tab=${tab}`, { waitUntil: "load", timeout: 60000 });
          // main يظهر قبل اللوحة الكسولة؛ العنوان h1 هو علامة اكتمالها.
          await settle(page, "h1");
          if (tab === "contacts" && seeded) {
            // بطاقة الجهة وحقوق البيانات: بحثٌ بدولة الرسالة المزروعة ثم فتح صاحبها. من راسلنا بلا حساب لا
            // يجده البحثُ بالبريد (بريده في lead_addresses وحدها).
            await page
              .locator("[data-contact-center] form input[maxlength='2']")
              .first()
              .fill("LK");
            await page.keyboard.press("Enter");
            // زرُّ نتيجة البحث وحدها: طابور التذاكر فيه «افتح» أيضاً، ويسبقها في الصفحة
            const openBtn = page
              .locator("[data-contact]")
              .getByRole("button", { name: /^(افتح|Open)$/ });
            // انتظارٌ حتميّ لنتيجة البحث بدل networkidle؛ غيابها يُسجَّل تحذيراً أدناه.
            await openBtn
              .first()
              .waitFor({ state: "visible", timeout: 15000 })
              .catch(() => {});
            if (await openBtn.count()) {
              await openBtn.first().click();
              // البطاقة قد تُركَّب خارج إطار العرض على الجوال؛ يكفي أن تُلحق، ولوحاتها يفحصها settlePanels.
              await page
                .locator("[data-contact-panel]")
                .first()
                .waitFor({ state: "attached", timeout: 30000 })
                .catch(() => warnings.push(`${where}: contact panel did not attach`));
            } else warnings.push(`${where}: seeded contact not found by search`);
          }
          if (tab === "contacts") {
            await settlePanels(page, where, failures);
            await exerciseQueue(page, where, failures, warnings);
          }
          await audit(page, where, failures, warnings);
          await walkFocus(page, where, failures, tab === "contacts" ? 400 : 160);
          walked.push(where);
        } catch (e) {
          failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
        }
      }
      // حالة التحميل: تُبطَّأ دوال الخادم فتظهر هياكل اللوحات معلنةً بـ role=status.
      try {
        await page.route("**/_serverFn/**", async (r) => {
          await new Promise((ok) => setTimeout(ok, 2500));
          await r.continue().catch(() => {});
        });
        await page.goto(`${BASE}/admin?tab=contacts`, { waitUntil: "commit", timeout: 60000 });
        const loading = await page
          .locator('[data-panel-state="loading"][role=status]')
          .first()
          .waitFor({ state: "attached", timeout: 15000 })
          .then(() => true)
          .catch(() => false);
        if (!loading) failures.push(`${tag} /admin?tab=contacts: no announced loading state`);
        await page.unroute("**/_serverFn/**");
        walked.push(`${tag} /admin?tab=contacts (slow server)`);
      } catch (e) {
        failures.push(`${tag} admin loading state: ${String(e.message).slice(0, 160)}`);
      }
      // حالة الخطأ: تفشل getLaunchReadiness وحدها (بقيّة الصفحة تعمل)، فتقول لوحتها
      // «تعذّر» ولا تقول «لا شيء ناقص».
      try {
        let failedReadiness = 0;
        await page.route("**/_serverFn/**", async (r) => {
          const res = await r.fetch();
          const body = await res.text();
          if (body.includes(READINESS_MARKER)) {
            failedReadiness++;
            return r.fulfill({ status: 500, body: "{}" });
          }
          return r.fulfill({ response: res, body });
        });
        await page.goto(`${BASE}/admin?tab=golive`, { waitUntil: "load", timeout: 60000 });
        await settle(page);
        // react-query يعيد المحاولة ثلاثاً قبل الفشل.
        const said = await page
          .locator('[data-launch-readiness] [data-panel-state="error"]')
          .waitFor({ state: "visible", timeout: 30000 })
          .then(() => true)
          .catch(() => false);
        if (!failedReadiness) failures.push(`${tag} golive: getLaunchReadiness was never called`);
        if (!said) failures.push(`${tag} golive: LaunchReadiness shows no failure state`);
        const panel = (await page.locator("[data-launch-readiness]").innerText()).trim();
        if (/لا شيء ناقص|Nothing in this list is missing/i.test(panel))
          failures.push(`${tag} golive: LaunchReadiness claims ready after a failed read`);
        if (await page.locator('main > [data-panel-state="error"]').count())
          failures.push(`${tag} golive: the whole page failed, not only the readiness panel`);
        await audit(page, `${tag} /admin?tab=golive (readiness failed)`, failures, warnings);
        await page.unroute("**/_serverFn/**");
        walked.push(`${tag} /admin?tab=golive (readiness failed)`);
      } catch (e) {
        failures.push(`${tag} admin error state: ${String(e.message).slice(0, 160)}`);
      }
    }
    for (const e of errors) failures.push(`${tag}: page error ${e}`);
    await ctx.close();
  }

await browser.close();
for (const w of warnings) console.warn(`! ${w}`);
for (const w of walked) console.log(`  ✓ ${w}`);
if (!admin) console.log("  (E2E_ROLES=1 غير مضبوط: شاشات الإدارة لم تُمشَ)");
if (failures.length) {
  console.error(`\n✗ ${failures.length} مشكلة في جولة مركز التواصل:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`\n✓ جولة مركز التواصل: ${walked.length} زيارة`);
