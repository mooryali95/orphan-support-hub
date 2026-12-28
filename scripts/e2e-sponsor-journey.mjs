#!/usr/bin/env node
// رحلة الكافل على الشيفرة الحقيقية (لا /try) وبيانات مزروعة: الصفحة الرئيسية وشريط
// «أطفالٌ ينتظرون كافلاً»، ثم /orphans، ثم صفحة طفل، ثم ورقة الدعم (شهريٌّ افتراضاً،
// بعملة الدافع، و«مرّة واحدة، أو رسالة…»)، ثم بدء كفالةٍ شهرية للضيف بالمزوّد التجريبي حتى صفحة
// الشكر و«احفظ دعمك في حسابك». Sprint 2 · E1 في docs/product/backlog.ar.md.
//
// Sponsor journey on real (non trial) code with seeded data, at 390x844 in Arabic
// and English. The thanks page, the /claim invalid link state and «أثري» for the
// seeded sponsor are also audited at 360 and 390, light and dark (Q6). Every page must have: no forced sign in, no dead end, tap targets of
// at least 44px, no text under 13px, no horizontal scroll, no serious or critical
// axe violation, exactly one h1.
//
//   # Supabase محلي بالهجرات (supabase start)، ثم خادم التطوير: البناء الإنتاجي يثبّت
//   # NODE_ENV=production فيحذف المزوّد التجريبي، وهذا مقصود (لا fake في بثٍّ أبداً).
//   PAYMENTS_ENV=test PAYMENTS_FAKE=1 PAYMENTS_FAKE_SECRET=<16+ chars, test only> \
//     PUBLIC_BASE_URL=http://127.0.0.1:4173 SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//     VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… npx vite dev --port 4173 --strictPort &
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… PAYMENTS_FAKE_SECRET=… npm run test:e2e:journey
//
// الزرع للقاعدة المحلية وحدها (assertLocalTarget): يرفع قفل الدفع، ويفعّل الدول
// الأساسية، ويضيف طريق دفعٍ تجريبياً (env = 'test'، المزوّد fake الذي لا يقبل live)
// إلى النسخة المنشورة، ويزرع أطفالاً معتمدين في سريلانكا لجهةٍ لها إعداد تحويلٍ فعّال (ويحتاج
// حسابات الأدوار: npm run seed:roles). لا مفتاح حيّ في أيّ خطوة.
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

import { baseUrl } from "./build-output.mjs";
import { axeSource, requireDeps } from "./e2e-deps.mjs";
import { checkOneH1 } from "./e2e-pages.mjs";
import {
  ROLE_ACCOUNTS,
  assertLocalTarget,
  rolePassword,
  sessionStorageKey,
  signIn,
} from "./role-accounts.mjs";
import { settle, startWatchdog, withTimeouts } from "./e2e-guard.mjs";

startWatchdog("e2e-sponsor-journey", 20);

/** أطفالٌ مزروعون بمعرّفاتٍ ثابتة، فيعيد الزرع كتابتهم لا تكرارهم. */
export const JOURNEY_CHILDREN = [
  { id: "e2e00000-0000-4000-8000-000000000001", code: "E2E-J1", name: "سلمى" },
  { id: "e2e00000-0000-4000-8000-000000000002", code: "E2E-J2", name: "يوسف" },
  { id: "e2e00000-0000-4000-8000-000000000003", code: "E2E-J3", name: "مريم" },
];
export const JOURNEY_COUNTRY = "LK";
/** جهةٌ مزروعة لأطفال الرحلة: لا تحصيل لطفلٍ بلا جهةٍ لها إعداد تحويلٍ فعّال (transfer_support_open). */
export const JOURNEY_ORG = "e2e00000-0000-4000-a000-000000000001";
const JOURNEY_SETTING = "e2e00000-0000-4000-b000-000000000001";
export const JOURNEY_EMAIL = "journey-guest@e2e.invalid";
export const VIEWPORT = { width: 390, height: 844 };
export const MIN_TAP = 44;
export const MIN_FONT_PX = 13;
const LANGS = ["ar", "en"];
/** Q6: كلّ حالةٍ تبلغها الجولة تُدقَّق بالعرضين، فاتحاً وداكناً (ثيم «تلقائي» يتبع النظام). */
export const AUDIT_WIDTHS = [360, 390];
export const COLOR_SCHEMES = ["light", "dark"];
/** عنوان حالة الرابط الباطل في /claim (badH في claim.tsx). */
export const CLAIM_BAD = /الرابط غير صالح|This link isn't valid/;
/** زرّ الدفع في لوحة الضيف الشهرية (GuestChildMonthly). */
const PAY_NAME = /ادفع الشهر الأوّل|Pay the first month/;
/** عنوان عرض الحفظ في صفحة الشكر (claimTitle وmonthlyClaimTitle في support_.thanks.tsx). */
export const CLAIM_TITLE =
  /احفظ دعمك في حسابك|Save your support to your account|سجّل الآن لتتعرّف على من تكفله|Sign up now to meet who you sponsor/;

/** وضع المنصّة المكتوب في src/config/platform.ts: في «trial» يُخفى شريط الرئيسية عمداً. */
export function platformMode(source) {
  return /PLATFORM_MODE: PlatformMode = "(\w+)"/.exec(source)?.[1] ?? "unknown";
}
/**
 * E2: ميزانيّتا الرحلة من الرئيسية إلى بدء الدفع. اللمسات صارمة: هدف الخلفية ≤3، وهو العدد
 * الحقيقي اليوم (البطل «اكفل طفلاً» ← بطاقة في /orphans ← «ادفع الشهر الأوّل»؛ وفي الوضع
 * الحقيقي يختصرها شريط «أطفالٌ ينتظرون كافلاً» إلى لمستين). الزمن فضفاض عمداً: خادم التطوير
 * يترجم كلّ مسارٍ أوّل مرّة، فالحدّ ضعف أسوأ ما يُتوقّع تقريباً لئلّا يتذبذب CI، ويضيَّق
 * من الأرقام المسجّلة في e2e-journey-metrics.json لا تخميناً.
 */
export const JOURNEY_TAP_BUDGET = 3;
export const JOURNEY_TIME_BUDGET_MS = 120_000;
export const JOURNEY_METRICS_FILE = "e2e-journey-metrics.json";

/** يحكم على قياس رحلةٍ واحدة: لمساتٌ تتجاوز الميزانية أو زمنٌ يتجاوزها أو رحلةٌ لم تكتمل. */
export function journeyVerdict(run, budget = {}) {
  const taps = budget.taps ?? JOURNEY_TAP_BUDGET;
  const ms = budget.ms ?? JOURNEY_TIME_BUDGET_MS;
  const steps = run.steps ?? [];
  const totalMs = steps.reduce((sum, s) => sum + s.ms, 0);
  const tapCount = steps.filter((s) => s.tap).length;
  const problems = [];
  if (!run.reached) problems.push(`${run.lang}: did not reach the checkout start`);
  if (tapCount > taps)
    problems.push(`${run.lang}: ${tapCount} taps from home to payment, budget ${taps}`);
  if (totalMs > ms) problems.push(`${run.lang}: ${totalMs}ms from home to payment, budget ${ms}ms`);
  return { lang: run.lang, path: run.path, taps: tapCount, totalMs, steps, problems };
}

/** ملخّص JSON يُطبع ويُرفع أثراً في CI. */
export function journeySummary(runs, budget = {}) {
  const results = runs.map((r) => journeyVerdict(r, budget));
  return {
    story: "E2",
    budget: {
      taps: budget.taps ?? JOURNEY_TAP_BUDGET,
      ms: budget.ms ?? JOURNEY_TIME_BUDGET_MS,
    },
    viewport: VIEWPORT,
    results,
    ok: results.every((r) => r.problems.length === 0),
  };
}

/** يقيس الرحلة الحقيقية: من الرئيسية إلى بدء الدفع بلمساتٍ يعدّها ويوقّت كلّ خطوة. */
async function measureJourney(browser, BASE, lang) {
  const ctx = await browser.newContext({
    viewport: VIEWPORT,
    locale: lang,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await ctx.addCookies([
    { name: "kh_lang", value: lang, domain: new URL(BASE).hostname, path: "/" },
  ]);
  const page = withTimeouts(await ctx.newPage());
  const steps = [];
  const run = { lang, steps, reached: false, path: "" };
  const timed = async (name, tap, fn) => {
    const t0 = Date.now();
    await fn();
    steps.push({ name, tap, ms: Date.now() - t0, url: new URL(page.url()).pathname });
  };
  try {
    await timed("open home", false, () =>
      page.goto(`${BASE}/`, { waitUntil: "load", timeout: 60000 }),
    );
    const stripCard = page.locator('[data-home-ready] a[href^="/orphans/"]').first();
    const viaStrip = await stripCard
      .waitFor({ state: "visible", timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    if (viaStrip) {
      run.path = "strip";
      await timed("tap a waiting child", true, async () => {
        await stripCard.click();
        await page.waitForURL(/\/orphans\/[^/?#]+/, { timeout: 45000 });
      });
    } else {
      run.path = "hero";
      await timed("tap «sponsor a child»", true, async () => {
        await page.locator('a[data-hero-action][href="/orphans"]').first().click();
        await page.waitForURL(/\/orphans(\?|#|$)/, { timeout: 45000 });
      });
      await timed("tap a child card", true, async () => {
        const card = page.locator('a[href^="/orphans/"]').first();
        await card.waitFor({ state: "visible", timeout: 45000 });
        await card.click();
        await page.waitForURL(/\/orphans\/[^/?#]+/, { timeout: 45000 });
      });
    }
    await timed("tap pay", true, async () => {
      const pay = page
        .locator("[data-guest-child-monthly]")
        .getByRole("button", { name: PAY_NAME });
      await pay.waitFor({ state: "visible", timeout: 45000 });
      for (let i = 0; i < 90 && !(await pay.isEnabled()); i++) await page.waitForTimeout(500);
      await pay.click();
      await page.waitForURL(/\/support\/thanks\?g=|fake_checkout=/, { timeout: 45000 });
    });
    run.reached = true;
  } catch (e) {
    run.error = String(e.message).split("\n")[0].slice(0, 200);
  }
  await ctx.close();
  return run;
}

const BLOCKING = new Set(["serious", "critical"]);

/** ما يُعدّ عنصراً تفاعلياً يُقاس هدف لمسه. */
export const INTERACTIVE =
  "a[href], button, input:not([type=hidden]), select, textarea, summary, " +
  "[role=button], [role=link], [role=radio], [role=tab], [role=checkbox], [role=switch], [role=option]";

async function rest(url, key, path, init = {}) {
  const res = await fetch(url + path, {
    ...init,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      prefer: "resolution=merge-duplicates,return=representation",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path}: ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

/**
 * صفحة دفعٍ فتحها ضيفٌ تحجز الطفل يوماً، فلا يبدأ غيره الدفع له. كلُّ لغةٍ تُقاس بضيفٍ جديد
 * على الطفل نفسه، فيُحرَّر بينهما في القاعدة المحلية وحدها.
 */
export async function freeChildren(env = process.env) {
  assertLocalTarget(env.SUPABASE_URL, env);
  const ids = JOURNEY_CHILDREN.map((c) => c.id).join(",");
  const path = `/rest/v1/guest_supports?orphan_id=in.(${ids})`;
  await rest(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, path, { method: "DELETE" });
}

/** يزرع ما تحتاجه الرحلة على القاعدة المحلية، ويعيد ما يلزم الجولة. */
export async function seedJourney(env = process.env) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL وSUPABASE_SERVICE_ROLE_KEY مطلوبان");
  assertLocalTarget(url, env);
  const json = (method, body) => ({ method, body: JSON.stringify(body) });

  // الدفع يبدأ في القاعدة موقوفاً؛ هنا يُرفع في القاعدة المحلية وحدها.
  await rest(
    url,
    key,
    "/rest/v1/platform_settings?id=eq.true",
    json("PATCH", { payments_on_hold: false, payments_hold_reason: null }),
  );
  await rest(
    url,
    key,
    "/rest/v1/countries?live_focus=eq.true",
    json("PATCH", { status: "active" }),
  );

  // طريقٌ تجريبيّ في النسخة المنشورة: الخادم يقرأه عبر server_checkout_options مع PAYMENTS_ENV=test،
  // والقراءة العامّة public_checkout_options تبقى live وحدها.
  const [set] = await rest(url, key, "/rest/v1/payment_route_sets?select=id&status=eq.published");
  if (!set) throw new Error("لا نسخة طرق دفعٍ منشورة");
  await rest(
    url,
    key,
    "/rest/v1/payment_routes?on_conflict=set_id,scope,priority",
    json("POST", {
      set_id: set.id,
      scope: "DEFAULT",
      priority: 40,
      provider_id: "fake",
      method_code: "card",
      label_ar: "بطاقة (تجريبي)",
      label_en: "Card (sandbox)",
      currency: "USD",
      recurring: true,
      enabled: true,
      env: "test",
    }),
  );
  await rest(url, key, "/rest/v1/payment_providers?id=eq.fake", json("PATCH", { stopped: false }));

  // بلا إعداد تحويلٍ فعّال لجهة الطفل يرفض الخادم البدء. الأسماء من حسابات الأدوار المزروعة قبلها.
  const listed = await rest(url, key, "/auth/v1/admin/users?per_page=1000");
  const uid = (role) => {
    const email = ROLE_ACCOUNTS.find((a) => a.key === role).email;
    const id = listed?.users?.find((u) => u.email === email)?.id;
    if (!id) throw new Error(`لا حساب ${email}: شغّل scripts/role-accounts.mjs --seed أوّلاً`);
    return id;
  };
  await rest(
    url,
    key,
    "/rest/v1/care_organizations?on_conflict=id",
    json("POST", {
      id: JOURNEY_ORG,
      name: "دارٌ للاختبار",
      status: "approved",
      country_code: JOURNEY_COUNTRY,
    }),
  );
  // الإعداد الفعّال لا يُعدَّل بعد إنشائه، فإعادة الزرع تتركه كما هو.
  await rest(url, key, "/rest/v1/transfer_settings?on_conflict=id", {
    ...json("POST", {
      id: JOURNEY_SETTING,
      country_code: JOURNEY_COUNTRY,
      org_id: JOURNEY_ORG,
      fee_policy: "wamy_bears",
      bank_account_ref: "E2E-0001",
      start_month: "2026-01-01",
      unbatched_days: 35,
      preparers: [uid("lk_data_entry")],
      approvers: [uid("admin")],
      confirmers: [uid("lk_supervisor")],
      status: "active",
      proposed_by: uid("lk_supervisor"),
      reason: "إعدادٌ مزروع لرحلة الكافل",
      decided_by: uid("admin"),
      decided_at: new Date().toISOString(),
      decide_reason: "إعدادٌ مزروع لرحلة الكافل",
    }),
    headers: { prefer: "resolution=ignore-duplicates,return=minimal" },
  });

  // الطفل محجوزٌ بعد دفعة الجولة السابقة: يُحرَّر في القاعدة المحلية فتُعاد الجولة.
  await freeChildren(env).catch(() => {});
  // النشر يمرّ بشرطه كما في الإنتاج (CP-06): يُزرع الملفّ قيد المراجعة، ثم شهادة وفاةٍ
  // وإثبات وصايةٍ موثّقان، ثم يُعتمد.
  await rest(
    url,
    key,
    "/rest/v1/orphans?on_conflict=id",
    json(
      "POST",
      JOURNEY_CHILDREN.map((c, i) => ({
        id: c.id,
        code: c.code,
        display_name: c.name,
        gender: i % 2 ? "male" : "female",
        monthly_need: 50,
        funded_monthly: 0,
        currency: "USD",
        status: "under_review",
        country: JOURNEY_COUNTRY,
        org_id: JOURNEY_ORG,
      })),
    ),
  );
  const docs = JOURNEY_CHILDREN.flatMap((c, i) =>
    ["death_certificate", "guardianship_proof"].map((kind, k) => ({
      id: `e2e00000-0000-4000-9000-0000000000${i}${k}`,
      orphan_id: c.id,
      kind,
      doc_type: kind,
      storage_path: `${c.id}/${kind}.pdf`,
      file_name: `${kind}.pdf`,
      verified: true,
      verified_at: new Date().toISOString(),
    })),
  );
  await rest(url, key, "/rest/v1/orphan_documents?on_conflict=id", json("POST", docs));
  for (const [i, c] of JOURNEY_CHILDREN.entries())
    await rest(
      url,
      key,
      `/rest/v1/orphans?id=eq.${c.id}`,
      json("PATCH", {
        status: "approved",
        approved_at: new Date(Date.now() - (i + 3) * 86400000).toISOString(),
      }),
    );
  return { child: JOURNEY_CHILDREN[0] };
}

/** حدثٌ موقَّع كما يرسله المزوّد التجريبي، إلى مسار الـwebhook الحقيقي. */
export function signedEvent(event, secret) {
  const raw = JSON.stringify({ occurred_at: new Date().toISOString(), ...event });
  return { raw, signature: createHmac("sha256", secret).update(raw).digest("hex") };
}

/** يقيس الصفحة: h1 واحد، بلا فيضٍ أفقي، أهداف لمس 44px، نصّ 13px فأكثر، ثم axe. */
export async function audit(page, where, failures, warnings, axeSrc) {
  await page.evaluate(async () => {
    await document.fonts?.ready;
    // entrance and hover transforms shrink a box for a moment; measure the settled layout
    const finite = document
      .getAnimations()
      .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity));
    await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  });
  const h1 = await checkOneH1(page, where);
  if (h1) failures.push(h1);
  const found = await page.evaluate(
    ({ sel, minTap, minFont }) => {
      const out = { overflow: 0, small: [], tiny: [] };
      const de = document.documentElement;
      out.overflow = de.scrollWidth - de.clientWidth;
      const shown = (el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return null;
        const s = getComputedStyle(el);
        if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0)
          return null;
        return r;
      };
      const label = (el) =>
        (
          el.getAttribute("aria-label") ||
          el.textContent ||
          el.getAttribute("name") ||
          el.id ||
          el.outerHTML.slice(0, 80)
        )
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 80);
      // WCAG 2.5.8: a link inside a sentence is exempt; its target is the line of text.
      const inlineInText = (el) => {
        if (el.tagName !== "A" || getComputedStyle(el).display !== "inline") return false;
        const p = el.parentElement;
        return !!p && (p.textContent ?? "").trim().length > (el.textContent ?? "").trim().length;
      };
      // a stretched link (::after absolute, inset 0) takes its positioned ancestor's box
      const stretched = (el) => {
        const a = getComputedStyle(el, "::after");
        if (a.content === "none" || a.position !== "absolute") return null;
        for (let p = el.parentElement; p; p = p.parentElement)
          if (getComputedStyle(p).position !== "static") return p;
        return null;
      };
      for (const el of document.querySelectorAll(sel)) {
        if (el.closest("[aria-hidden=true], [inert]")) continue;
        // map shapes: the map's own search and country list are the equivalent 44px
        // targets (WCAG 2.5.8 equivalent exception), measured as ordinary buttons
        if (el.closest("svg")) continue;
        const r = shown(el);
        if (!r || inlineInText(el)) continue;
        // a control wrapped in its label counts the label's box as its target
        const wrap = el.closest("label") ?? stretched(el);
        const box = wrap ? (shown(wrap) ?? r) : r;
        const w = Math.max(r.width, box.width);
        const h = Math.max(r.height, box.height);
        if (w + 0.5 < minTap || h + 0.5 < minTap)
          out.small.push(
            `${el.tagName.toLowerCase()} "${label(el)}" ${Math.round(w)}x${Math.round(h)}`,
          );
      }
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!el || seen.has(el) || !(n.textContent ?? "").trim()) continue;
        seen.add(el);
        if (el.closest("script, style, noscript, [aria-hidden=true], .sr-only")) continue;
        if (!shown(el)) continue;
        const px = parseFloat(getComputedStyle(el).fontSize);
        if (px + 0.01 < minFont)
          out.tiny.push(`${el.tagName.toLowerCase()} "${label(el)}" ${px}px`);
      }
      return out;
    },
    { sel: INTERACTIVE, minTap: MIN_TAP, minFont: MIN_FONT_PX },
  );
  if (found.overflow > 1) failures.push(`${where}: horizontal page scroll of ${found.overflow}px`);
  for (const s of found.small) failures.push(`${where}: tap target under ${MIN_TAP}px: ${s}`);
  for (const s of found.tiny) failures.push(`${where}: text under ${MIN_FONT_PX}px: ${s}`);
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

/** يدقّق الحالة الظاهرة بكلّ عرضٍ ونظام ألوان دون إعادة تحميل، فلا تضيع حالةٌ في الذاكرة. */
export async function auditMatrix(page, where, failures, warnings, axeSrc) {
  for (const width of AUDIT_WIDTHS)
    for (const colorScheme of COLOR_SCHEMES) {
      await page.setViewportSize({ width, height: VIEWPORT.height });
      await page.emulateMedia({ colorScheme });
      await audit(page, `${where} @${width} ${colorScheme}`, failures, warnings, axeSrc);
    }
  await page.setViewportSize(VIEWPORT);
  await page.emulateMedia({ colorScheme: "light" });
}

/** لا دخول مفروض: لم نُحوَّل إلى /auth ولا فُتح حوار دخولٍ أو حوارٌ يحجب الصفحة. */
async function noForcedSignIn(page, where, failures) {
  if (new URL(page.url()).pathname.startsWith("/auth"))
    failures.push(`${where}: redirected to sign in`);
  const blocking = page.locator(
    "[role=dialog][aria-modal=true]:visible, [role=alertdialog]:visible, " +
      "[role=dialog]:visible:has(input[type=email], input[type=password])",
  );
  if (await blocking.count()) failures.push(`${where}: a blocking or sign in dialog opened`);
}

/** لوحة الإشعارات على الهاتف: كلّها داخل الشاشة، وEscape يغلقها ويعيد التركيز إلى الجرس. */
async function checkBell(page, width, where) {
  const at = `${where} bell at ${width}`;
  await page.setViewportSize({ width, height: 844 });
  const bell = page.locator('button[aria-controls="notification-panel"]');
  await bell.click();
  const box = await page.locator("#notification-panel").boundingBox();
  const out = [];
  if (!box || box.x < 0 || box.x + box.width > width)
    out.push(`${at}: the panel is cut (x ${box?.x}, width ${box?.width})`);
  await page.keyboard.press("Escape");
  if (await page.locator("#notification-panel").count())
    out.push(`${at}: Escape leaves the panel open`);
  else if (!(await bell.evaluate((b) => b === document.activeElement)))
    out.push(`${at}: focus is lost after Escape`);
  return out;
}

async function main(env = process.env) {
  const { playwright } = requireDeps(["playwright", "axe-core"]);
  const axeSrc = axeSource();
  const BASE = baseUrl(env);
  const secret = env.PAYMENTS_FAKE_SECRET;
  if (!secret || secret.length < 16)
    throw new Error("PAYMENTS_FAKE_SECRET (16+ chars, test only) is required");
  const { child } = await seedJourney(env);
  const failures = [];
  const warnings = [];
  const walked = [];
  const browser = await playwright.chromium.launch();

  // E2: القياس أوّلاً، قبل جولة التدقيق التي تدفع وتحجز الأطفال المزروعين.
  const runs = [];
  for (const lang of LANGS) {
    runs.push(await measureJourney(browser, BASE, lang));
    await freeChildren(env);
  }
  const summary = journeySummary(runs);
  writeFileSync(JOURNEY_METRICS_FILE, JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));
  for (const r of runs) if (r.error) failures.push(`journey ${r.lang}: ${r.error}`);
  for (const r of summary.results) failures.push(...r.problems.map((p) => `journey ${p}`));

  for (const lang of LANGS) {
    // كلّ لغةٍ تكفل طفلاً غير محجوز: الأوّل بالعربية والثاني بالإنجليزية.
    const target = JOURNEY_CHILDREN[LANGS.indexOf(lang)] ?? child;
    const tag = `${lang} ${VIEWPORT.width}`;
    const ctx = await browser.newContext({
      viewport: VIEWPORT,
      locale: lang,
      isMobile: true,
      hasTouch: true,
      reducedMotion: "reduce",
      bypassCSP: true,
    });
    await ctx.addCookies([
      { name: "kh_lang", value: lang, domain: new URL(BASE).hostname, path: "/" },
    ]);
    const page = withTimeouts(await ctx.newPage());
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));
    const step = async (name, fn) => {
      const where = `${tag} ${name}`;
      try {
        await fn(where);
        await noForcedSignIn(page, where, failures);
        walked.push(where);
        return true;
      } catch (e) {
        failures.push(`${where}: ${String(e.message).split("\n")[0].slice(0, 200)}`);
        return false;
      }
    };

    // 1) الرئيسية: شريط «أطفالٌ ينتظرون كافلاً» يحمل بطاقةً حقيقية وبابَ /orphans.
    await step("/", async (where) => {
      await page.goto(`${BASE}/`, { waitUntil: "load", timeout: 60000 });
      const strip = page.locator("[data-home-ready]");
      const mode = platformMode(readFileSync("src/config/platform.ts", "utf8"));
      const hasStrip = await strip
        .waitFor({ state: "attached", timeout: 20000 })
        .then(() => true)
        .catch(() => false);
      if (!hasStrip) {
        // the strip is real mode only; while the platform runs as a trial it is hidden on purpose
        if (mode === "trial")
          warnings.push(
            `${where}: PLATFORM_MODE is "trial", the waiting strip is hidden by design`,
          );
        else failures.push(`${where}: no «أطفالٌ ينتظرون كافلاً» strip in ${mode} mode`);
        if (!(await page.locator('a[href="/orphans"], a[href^="/try"]').count()))
          failures.push(`${where}: no way from home to the children`);
        return audit(page, where, failures, warnings, axeSrc);
      }
      await strip.scrollIntoViewIfNeeded({ timeout: 30000 });
      await strip
        .locator('a[href^="/orphans/"]')
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      if (!(await strip.locator('a[href="/orphans"]').count()))
        failures.push(`${where}: the waiting strip has no way to /orphans`);
      await audit(page, where, failures, warnings, axeSrc);
    });

    // 2) /orphans: البطاقة المزروعة ظاهرة وتقود إلى صفحتها.
    await step("/orphans", async (where) => {
      await page.goto(`${BASE}/orphans`, { waitUntil: "load", timeout: 60000 });
      const card = page.locator(`a[href^="/orphans/${target.id}"]`).first();
      await card.waitFor({ state: "visible", timeout: 30000 });
      await audit(page, where, failures, warnings, axeSrc);
      await card.click();
      await page.waitForURL(`**/orphans/${target.id}**`, { timeout: 30000 });
    });

    // 3) صفحة الطفل وورقة الدعم: شهريٌّ افتراضاً، عملة الدافع، «مرّة واحدة، أو رسالة…».
    const sheetOk = await step("child page", async (where) => {
      if (!page.url().includes(target.id))
        await page.goto(`${BASE}/orphans/${target.id}`, { waitUntil: "load", timeout: 60000 });
      const form = page.locator("#sponsor-form");
      await form.waitFor({ state: "visible", timeout: 30000 });
      const monthly = form.locator("[data-guest-child-monthly]");
      await monthly.waitFor({ state: "visible", timeout: 30000 });
      const label = (await form.locator("label[for=amount]").innerText()).trim();
      if (!/USD|\$|دولار/.test(label))
        failures.push(`${where}: amount label does not name the payer currency (${label})`);
      const amount = await form.locator("#amount").inputValue();
      if (!(Number(amount) >= 5)) failures.push(`${where}: no default amount (${amount})`);
      // the pay button waits for PayRoutePanel; then it must be enabled for a guest
      const pay = monthly.getByRole("button", { name: PAY_NAME });
      await pay.waitFor({ state: "visible", timeout: 30000 });
      if (!(await pay.isEnabled({ timeout: 30000 })))
        throw new Error("the guest pay button stays disabled");
      await audit(page, where, failures, warnings, axeSrc);

      const more = form.locator("[data-more-options]");
      await more.locator("summary").click();
      if (!(await more.evaluate((d) => d.open)))
        failures.push(`${where}: «مرّة واحدة، أو رسالة…» did not open`);
      const checked = await more.locator("[role=radio][aria-checked=true]").innerText();
      if (!/شهري|Monthly/i.test(checked))
        failures.push(`${where}: the default cadence is not monthly (${checked})`);
      // a guest payment carries no message: whoever writes one is told before paying
      const unsent = monthly.locator("[data-guest-unsent]");
      if (await unsent.count()) failures.push(`${where}: the unsent message note shows unasked`);
      await more.locator("#message").fill("…");
      await unsent.waitFor({ state: "visible", timeout: 10000 });
      await audit(page, `${where} (more options)`, failures, warnings, axeSrc);
      await more.locator("#message").fill("");
      await unsent.waitFor({ state: "detached", timeout: 10000 });
      // once is once in the amount's own label too, and back to monthly before paying
      const [every, once] = [
        more.locator("[role=radio]").first(),
        more.locator("[role=radio]").last(),
      ];
      await once.click();
      const onceLabel = (await form.locator("label[for=amount]").innerText()).trim();
      if (/شهري|Monthly/i.test(onceLabel))
        failures.push(`${where}: the amount still says monthly after once (${onceLabel})`);
      await every.click();
      await more.locator("summary").click();
      // the bar that leads to the form is gone while the form is on the screen
      await monthly.getByRole("button", { name: PAY_NAME }).scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      if (await page.locator('a[href="#sponsor-form"]').count())
        failures.push(`${where}: the bar still covers the form it leads to`);
      // whoever pays in a language the account pages do not speak yet is told before paying
      const told = await monthly.locator("[data-account-arabic]").count();
      if (told !== (lang === "ar" ? 0 : 1))
        failures.push(`${where}: ${told} notes about the language of the account pages`);
    });

    // 3ب) «ادعم هذا المكان بلا حساب»: المكان مختار، فبطاقته وزرّ دفعها أوّل ما يُرى ولا يغطّيهما شيء.
    if (sheetOk)
      await step("/support for the child's place", async (where) => {
        const place = withTimeouts(await ctx.newPage());
        await place.goto(`${BASE}/orphans/${target.id}`, { waitUntil: "load", timeout: 60000 });
        const door = place.locator("[data-guest-general]");
        await door.waitFor({ state: "visible", timeout: 30000 });
        await door.click();
        await place.waitForURL(/\/support\?c=/, { timeout: 30000 });
        await place.locator("#picks").waitFor({ state: "attached", timeout: 30000 });
        const act = place.locator("[data-sheet-cta] button").first();
        await act.waitFor({ state: "visible", timeout: 30000 });
        await place.waitForTimeout(500);
        const open = await act.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.bottom - 4);
          return r.top >= 0 && r.bottom <= innerHeight && !!at && el.contains(at);
        });
        if (!open)
          failures.push(`${where}: the pay button is off the screen or covered on arrival`);
        await place.close();
      });

    // 4) بدء الكفالة الشهرية للضيف: المزوّد التجريبي يعيد إلى صفحة الشكر مباشرةً.
    let guestId = null;
    if (sheetOk)
      await step("guest monthly start", async () => {
        await page
          .locator("[data-guest-child-monthly]")
          .getByRole("button", { name: PAY_NAME })
          .click();
        await page.waitForURL(/\/support\/thanks\?g=[0-9a-f-]{36}.*fake_checkout=/, {
          timeout: 45000,
        });
        guestId = new URL(page.url()).searchParams.get("g");
      });

    // 5) حدث الدفع الموقَّع إلى مسار الـwebhook الحقيقي، ثم «احفظ دعمك في حسابك».
    if (guestId)
      await step("/support/thanks", async (where) => {
        const [g] = await rest(
          env.SUPABASE_URL,
          env.SUPABASE_SERVICE_ROLE_KEY,
          `/rest/v1/guest_supports?select=amount,currency,provider,provider_checkout_id&id=eq.${guestId}`,
        );
        if (g?.provider !== "fake") throw new Error(`checkout provider is ${g?.provider}`);
        // قبل التأكيد: المبلغ و«لا تدفع مرّةً أخرى»، بلا بابٍ إلى دفعةٍ ثانية ولا زرّ إلغاء
        const main = page.locator("main");
        await main.locator("[data-pending-amount]").waitFor({ state: "visible", timeout: 45000 });
        const waiting = await main.innerText();
        if (!(await main.locator("[data-pay-once]").count()))
          failures.push(`${where}: the waiting page does not say to pay once only`);
        if (
          (await main.locator('a[href^="/support"]').count()) ||
          /ألغِ الكفالة|Cancel the monthly/.test(waiting)
        )
          failures.push(`${where}: a second payment or a cancel is offered before confirmation`);
        const { raw, signature } = signedEvent(
          {
            id: `evt_journey_${guestId}`,
            kind: "payment.succeeded",
            guest_support_id: guestId,
            checkout_id: g.provider_checkout_id,
            payment_id: `pay_journey_${guestId}`,
            subscription_id: `fake_sub_${g.provider_checkout_id.replace(/^fake_/, "")}`,
            email: JOURNEY_EMAIL.replace("@", `+${lang}@`),
            amount: Number(g.amount),
            currency: g.currency,
          },
          secret,
        );
        const res = await fetch(`${BASE}/api/payments/webhook/fake/test`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-fake-signature": signature },
          body: raw,
        });
        if (!res.ok) throw new Error(`webhook ${res.status} ${(await res.text()).slice(0, 120)}`);
        const claim = page.locator("[data-guest-claim]");
        await claim.waitFor({ state: "visible", timeout: 45000 });
        const text = await claim.innerText();
        // monthly guests read the monthly title (meet who you sponsor); one-off guests «احفظ دعمك في حسابك»
        if (!CLAIM_TITLE.test(text))
          failures.push(`${where}: no offer to save the sponsorship to an account`);
        const head = await page.locator("[data-thanks-headline]").innerText();
        if (/تعذّر|failed|could not/i.test(head))
          failures.push(`${where}: the headline reads as a failure (${head})`);
        // no dead end: a way forward that is not sign in
        if (!(await claim.locator("button, a[href]").count()))
          failures.push(`${where}: no action in the claim offer`);
        await auditMatrix(page, where, failures, warnings, axeSrc);

        // من أغلق الصفحة يعود إلى إيصاله من الجهاز نفسه: `/claim` بلا رابط، وسطرٌ في صفحة «ادعم»
        const later = withTimeouts(await ctx.newPage());
        await later.goto(`${BASE}/claim`, { waitUntil: "load", timeout: 60000 });
        await later
          .locator('[data-thanks-headline="paid"]')
          .waitFor({ state: "visible", timeout: 45000 })
          .catch(() => failures.push(`${where}: closing the page loses the receipt`));
        await later.goto(`${BASE}/support`, { waitUntil: "load", timeout: 60000 });
        await later
          .locator(`[data-kept-receipt][href*="${guestId}"]`)
          .waitFor({ state: "visible", timeout: 45000 })
          .catch(() => failures.push(`${where}: /support has no way back to the receipt`));
        await later.close();
      });

    // 6) /claim: الحالة التي تبلغها الجولة دون بريدٍ حقيقي هي الرابط الباطل (رمزٌ لا يطابق شيئاً).
    // الرابط الصالح يصل بالبريد فقط؛ وإيصال هذا الجهاز فُحص في الخطوة السابقة.
    await step("/claim (invalid link)", async (where) => {
      await page.goto(`${BASE}/claim#t=${"x".repeat(43)}`, { waitUntil: "load", timeout: 60000 });
      await page
        .locator("h1", { hasText: CLAIM_BAD })
        .waitFor({ state: "visible", timeout: 45000 });
      await auditMatrix(page, where, failures, warnings, axeSrc);
    });

    for (const e of errors) failures.push(`${tag}: page error ${e}`);
    await ctx.close();
  }

  // 7) «أثري» (/dashboard) لكافلٍ مسجَّل: حساب الدور «sponsor» الذي يزرعه roles-e2e قبل هذه الخطوة.
  const anon = env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY;
  const sponsor = ROLE_ACCOUNTS.find((a) => a.key === "sponsor");
  const session = anon
    ? await signIn(env.SUPABASE_URL, anon, sponsor.email, rolePassword(env)).catch((e) => {
        warnings.push(`«أثري»: no seeded sponsor account (${e.message}); run the role seed first`);
        return null;
      })
    : (warnings.push("«أثري»: SUPABASE_PUBLISHABLE_KEY is not set, signed in pages skipped"), null);
  if (session)
    for (const lang of LANGS) {
      const where = `${lang} /dashboard «أثري»`;
      const ctx = await browser.newContext({
        viewport: VIEWPORT,
        locale: lang,
        isMobile: true,
        hasTouch: true,
        reducedMotion: "reduce",
        bypassCSP: true,
      });
      await ctx.addCookies([
        { name: "kh_lang", value: lang, domain: new URL(BASE).hostname, path: "/" },
      ]);
      await ctx.addInitScript(
        ([k, v]) => {
          try {
            localStorage.setItem(k, v);
          } catch {
            /* storage blocked */
          }
        },
        [sessionStorageKey(env.SUPABASE_URL), JSON.stringify(session)],
      );
      const page = withTimeouts(await ctx.newPage());
      try {
        await page.goto(`${BASE}/dashboard`, { waitUntil: "load", timeout: 60000 });
        await page.locator("h1").first().waitFor({ state: "visible", timeout: 45000 });
        if (new URL(page.url()).pathname.startsWith("/auth"))
          throw new Error("the signed in sponsor was sent to sign in");
        await auditMatrix(page, where, failures, warnings, axeSrc);
        for (const width of [390, 360]) failures.push(...(await checkBell(page, width, where)));
        walked.push(where);
      } catch (e) {
        failures.push(`${where}: ${String(e.message).split("\n")[0].slice(0, 200)}`);
      }
      await ctx.close();
    }

  await browser.close();
  for (const w of warnings) console.warn(`! ${w}`);
  for (const w of walked) console.log(`  ✓ ${w}`);
  if (failures.length) {
    console.error(`\n✗ ${failures.length} مشكلة في رحلة الكافل:`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log(`\n✓ رحلة الكافل: ${walked.length} خطوة`);
}

if (process.argv[1]?.endsWith("e2e-sponsor-journey.mjs"))
  main().catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
