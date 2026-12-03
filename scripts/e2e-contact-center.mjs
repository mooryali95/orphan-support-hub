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
import { assertLocalTarget, totp } from "./role-accounts.mjs";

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

/**
 * الإدارة تطلب aal2: يُسجَّل عاملُ TOTP لحساب المشرف المحلي ويُتحقَّق منه، فتصير
 * الجلسة aal2. يتطلّب [auth.mfa.totp] enroll_enabled وverify_enabled في نسخة
 * config.toml المحلية (تُضاف في CI على نسخة العدّاء وحدها).
 */
async function stepUp(role, env = process.env) {
  const url = env.SUPABASE_URL;
  const anon = env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY;
  const call = async (path, token, body) => {
    const res = await fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: {
        apikey: anon,
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${(await res.text()).slice(0, 160)}`);
    return res.json();
  };
  const token = role.session.access_token;
  // عاملٌ واحد لكلّ جولة: تُحذف عوامل الجولات السابقة بمفتاح الخدمة المحلي، فتُعاد الجولة.
  const user = await call("/auth/v1/user", token);
  const service = env.SUPABASE_SERVICE_ROLE_KEY;
  for (const old of user.factors ?? []) {
    if (!service) throw new Error("admin already has an MFA factor; set SUPABASE_SERVICE_ROLE_KEY");
    await fetch(`${url}/auth/v1/admin/users/${user.id}/factors/${old.id}`, {
      method: "DELETE",
      headers: { apikey: service, authorization: `Bearer ${service}` },
    });
  }
  const f = await call("/auth/v1/factors", token, {
    factor_type: "totp",
    friendly_name: `e2e-walk-${Date.now()}`,
  });
  const ch = await call(`/auth/v1/factors/${f.id}/challenge`, token, {});
  const session = await call(`/auth/v1/factors/${f.id}/verify`, token, {
    challenge_id: ch.id,
    code: totp(f.totp.secret),
  });
  return { ...role, session: { ...role.session, ...session } };
}

const plain = (await roleSessions()).find((r) => r.key === "admin");
const admin = plain ? await stepUp(plain) : undefined;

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
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));

    // 1) /contact كما يصل، ثم بخادمٍ معطّل: لا يبقى النموذج معلّقاً بزرٍّ معطّل بلا سبب.
    try {
      await page.goto(`${BASE}/contact`, { waitUntil: "networkidle", timeout: 45000 });
      const dir = await page.evaluate(() => document.documentElement.dir);
      if (dir !== (lang === "ar" ? "rtl" : "ltr")) failures.push(`${tag} /contact: dir=${dir}`);
      await audit(page, `${tag} /contact`, failures, warnings);
      await walkFocus(page, `${tag} /contact`, failures, 20);
      await page.route("**/api/comms/contact", (r) => r.fulfill({ status: 500, body: "x" }));
      await page.reload({ waitUntil: "networkidle" });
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
          await page.goto(`${BASE}/admin?tab=${tab}`, { waitUntil: "networkidle", timeout: 60000 });
          await page.waitForTimeout(1500);
          if (tab === "contacts" && seeded) {
            // بطاقة الجهة وحقوق البيانات: بحثٌ بالبريد المزروع ثم فتح الجهة.
            await page.locator("input[type=email]").first().fill(SEED_EMAIL);
            await page.keyboard.press("Enter");
            await page.waitForLoadState("networkidle");
            const openBtn = page.getByRole("button", { name: /^(افتح|Open)$/ });
            if (await openBtn.count()) {
              await openBtn.first().click();
              await page.waitForLoadState("networkidle");
            } else warnings.push(`${where}: seeded contact not found by search`);
          }
          await audit(page, where, failures, warnings);
          await walkFocus(page, where, failures);
          walked.push(where);
        } catch (e) {
          failures.push(`${where}: ${String(e.message).slice(0, 160)}`);
        }
      }
      // حالة الخطأ: كلّ دالة خادم تفشل، فتقول كلّ لوحةٍ «تعذّر» ولا تقول «جاهز» أو «فارغ».
      try {
        await page.route("**/_serverFn/**", (r) => r.fulfill({ status: 500, body: "{}" }));
        await page.goto(`${BASE}/admin?tab=golive`, { waitUntil: "networkidle", timeout: 60000 });
        // react-query يعيد المحاولة ثلاثاً قبل الفشل؛ ننتظر النصّ حتى عشرين ثانية.
        const said = await page
          .waitForFunction(
            () => /تعذّر|failed|could not/i.test(document.querySelector("main")?.innerText ?? ""),
            null,
            { timeout: 20000 },
          )
          .then(() => true)
          .catch(() => false);
        if (!said) failures.push(`${tag} /admin?tab=golive: no error text when the server fails`);
        await page.unroute("**/_serverFn/**");
        walked.push(`${tag} /admin?tab=golive (server down)`);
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
