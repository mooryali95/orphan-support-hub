#!/usr/bin/env node
// بروفة «عطاؤك حتى يصل» (المرحلة الأولى) على التطبيق الحقيقي: قاعدةٌ ومصادقةٌ وتخزين ملفّات
// حقيقية، وكلّ شخصٍ يدخل بجهازه: رمز بريده ثم رمز تطبيقه. بعد كلّ خطوةٍ تُقرأ الشاشة ويُقرأ
// الصفّ في القاعدة، ولا خادم مقلَّد في أيّ موضع.
//
// Rehearsal of one gift month on the real application: real sign in with two factors, real server
// functions, real database and real file storage, by the real roles. After every step both the
// words on the screen and the row in the database are checked.
//
//   PAYMENTS_ENV=test PAYMENTS_FAKE=1 PAYMENTS_FAKE_SECRET=<16+ chars> LOVABLE_CRON_SECRET=<any> \
//     PUBLIC_BASE_URL=http://127.0.0.1:4173 SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… \
//     VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… npx vite dev --port 4173 --strictPort &
//   npm run test:e2e:gift-month      # بالمتغيّرات نفسها، ومعها SUPABASE_PUBLISHABLE_KEY
//
// محلّيٌّ وحده (assertLocalTarget على Supabase والقاعدة والبريد)، ويُعاد بلا تنظيف: كلّ تشغيلٍ
// بجهةٍ وأطفالٍ وكافلٍ جدد. ما كُتب في القاعدة مباشرةً يُطبع في آخره بسببه (`ledger`).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { baseUrl } from "./build-output.mjs";
import { requireDeps } from "./e2e-deps.mjs";
import { startWatchdog } from "./e2e-guard.mjs";
import {
  answerSecondFactor,
  config,
  COUNTRY,
  DESK,
  device,
  enrolSecondFactor,
  ledger,
  mailCode,
  openDb,
  OTHER_COUNTRY,
  PHONE,
  providerEvent,
  reconcile,
  seedMonth,
  signInByMail,
} from "./gift-month-kit.mjs";

/** عالم البروفة: متصفّحٌ واحد، وجهازٌ لكلّ شخص، وقراءة القاعدة، وسجلّ ما ثبت وما لم يثبت. */
export function world({ cfg, browser, base, shots, state = {} }) {
  const sql = openDb(cfg);
  const book = ledger();
  const devices = new Map();
  const failures = [];
  const w = {
    cfg,
    browser,
    base,
    sql,
    s: state,
    note: book.note,
    facts: book.facts,
    failures,
    passed: 0,
    /** ما يجب أن يكون: يُطبع، والمخالف يُجمع ولا يوقف ما بعده. */
    check(label, ok, seen) {
      if (ok) {
        w.passed += 1;
        console.log(`  ✓ ${label}`);
      } else {
        const line = seen === undefined ? label : `${label}: ${JSON.stringify(seen)}`;
        failures.push(line);
        console.log(`  ✗ ${line}`);
      }
      return Boolean(ok);
    },
    /** صفّ القاعدة مقارناً بحقوله المتوقّعة وحدها. */
    row(label, row, want) {
      const seen = Object.fromEntries(Object.keys(want).map((k) => [k, row?.[k] ?? null]));
      return w.check(label, JSON.stringify(seen) === JSON.stringify(want), seen);
    },
    /** جهاز شخص: يُفتح مرّةً ويبقى. */
    async on(key, size = DESK) {
      if (!devices.has(key)) {
        const saved = w.s.sessions?.[key];
        devices.set(
          key,
          await device(browser, base, {
            size,
            address: w.s.address,
            ...(saved ? { state: saved } : {}),
          }),
        );
      }
      return devices.get(key).page;
    },
    async forget(key) {
      await devices.get(key)?.ctx.close();
      devices.delete(key);
    },
    async sessions() {
      const out = { ...(w.s.sessions ?? {}) };
      for (const [k, d] of devices) out[k] = await d.ctx.storageState();
      return out;
    },
    async shot(page, name, options = {}) {
      if (!shots) return;
      mkdirSync(shots, { recursive: true });
      await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true, ...options });
    },
    async close() {
      for (const d of devices.values()) await d.ctx.close();
      await sql.end();
    },
  };
  return w;
}

/** نصّ العنصر كما يُقرأ: بلا علامات العزل، والمسافات واحدة. */
export const said = async (locator) =>
  (await locator.innerText())
    .replace(/[\u2066-\u2069\u200e\u200f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const SECOND_FACTOR = {
  admin: { input: "#mfa-code" },
  team: { start: "تفعيل المصادقة الثنائية", input: "#mfa-settings-code" },
};

/** مدير: يدخل ببريده، فتوقفه بوّابة الإدارة حتى يفعّل عامله الثاني. */
async function adminEnters(w, key) {
  const page = await w.on(key);
  await signInByMail(w.cfg, w.base, page, w.s.people[key].email, "/admin");
  await page.locator("p.select-all").waitFor();
  const gated = await said(page.locator("h1"));
  const secret = await enrolSecondFactor(page, SECOND_FACTOR.admin);
  w.s.secrets[key] = secret;
  await page.locator('[role="tablist"], nav').first().waitFor();
  await page.locator("#mfa-code").waitFor({ state: "detached" });
  return gated;
}

/** عضو فريق: يدخل ببريده، ويفعّل عامله الثاني من حسابه. */
async function teamEnters(w, key) {
  const page = await w.on(key);
  await signInByMail(w.cfg, w.base, page, w.s.people[key].email, "/account");
  const secret = await enrolSecondFactor(page, SECOND_FACTOR.team);
  w.s.secrets[key] = secret;
  await page.getByText("جلسة موثّقة (aal2)").waitFor();
}

const TRANSFERS = "[data-transfer-batches]";
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const thisMonth = () => today().slice(0, 7);
const lastMonth = () => {
  const [y, m] = thisMonth().split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
};
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();

/** صفحة الدفع لدى المزوّد التجريبي ليست موقعاً حقيقياً: يُجاب عنوانها هنا كي يصل المتصفّح إليه. */
async function fakeProviderSite(page) {
  await page.route("https://fake.invalid/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "<h1>card page</h1>" }),
  );
}

/** لوحة التحويلات عند الإدارة، على دولة البروفة. */
async function adminTransfers(w, key) {
  const page = await w.on(key);
  await page.goto(`${w.base}/admin?tab=transfers`);
  await page.locator(TRANSFERS).waitFor();
  const picker = page.locator(`${TRANSFERS} select`).first();
  await picker.waitFor();
  if ((await picker.inputValue()) !== COUNTRY) await picker.selectOption(COUNTRY);
  await page.locator(`[data-transfer-board="${COUNTRY}"]`).waitFor();
  return page;
}

/** لوحةٌ مطويّة في التحويلات: تُفتح إن كانت مغلقة. */
async function openFold(page, name) {
  const fold = page.locator(`[data-transfer-fold="${name}"]`);
  await fold.waitFor();
  if (!(await fold.evaluate((d) => d.open))) await fold.locator("> summary").click();
  return fold;
}

/** خطوةٌ بسبب مكتوب: الزرّ، ثم السبب، ثم الإرسال. */
async function withReason(scope, hook, reason) {
  await scope.locator(`[data-reason-step="${hook}"]`).click();
  const form = scope.locator(`[data-reason-form="${hook}"]`);
  await form.locator("input, textarea").last().fill(reason);
  await form.locator('button[type="submit"]').click();
}

export const STEPS = [
  {
    name: "seed",
    async run(w) {
      w.s.address = `10.9.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
      w.s.secrets = {};
      Object.assign(w.s, await seedMonth(w.cfg, w.sql, w.note));
    },
  },
  {
    name: "1a. the admins and the officer",
    async run(w) {
      const [gateA] = await Promise.all([
        adminEnters(w, "adminA"),
        adminEnters(w, "adminB"),
        adminEnters(w, "approver"),
      ]);
      w.check(
        "an admin meets the second factor before the panel",
        gateA === "فعّل المصادقة الثنائية",
        gateA,
      );
      const factors = await w.sql`
        select count(*)::int as n from auth.mfa_factors f
         where f.status = 'verified' and f.user_id in ${w.sql(
           ["adminA", "adminB", "approver"].map((k) => w.s.people[k].id),
         )}`;
      w.check("three verified factors are stored", factors[0].n === 3, factors[0]);

      const a = await w.on("adminA");
      await a.goto(`${w.base}/admin?tab=contacts`);
      const panel = a.locator("[data-sg-officers]");
      await panel.waitFor();
      await panel.getByLabel("معرّف حساب المدير").fill(w.s.people.adminB.id);
      await panel.locator("input").last().fill("مسؤولة الحماية في الندوة");
      await panel.getByRole("button", { name: "امنح", exact: true }).click();
      const line = panel.locator("li", { hasText: "b•••" });
      await line.getByText("سارية", { exact: true }).waitFor();
      w.check("the screen names the officer as active", true);
      const [officer] = await w.sql`
        select granted_by, revoked_at from public.cc_safeguarding_officers
         where user_id = ${w.s.people.adminB.id}`;
      w.row("the database holds the officer, named by admin A", officer, {
        granted_by: w.s.people.adminA.id,
        revoked_at: null,
      });
    },
  },
  {
    name: "1b. the transfer setting, by two admins",
    async run(w) {
      const child = w.s.children.mother;
      const visitor = await w.on("visitor", PHONE);
      await visitor.goto(`${w.base}/orphans/${child.id}`);
      const closed = visitor.locator("[data-support-not-open]");
      await closed.waitFor();
      w.check(
        "before the setting, a visitor reads that payments are not open here",
        (await said(closed)) === "لم يُفتح التحصيل لهذا البلد بعد.",
        await said(closed),
      );
      w.check(
        "and is offered nothing to pay",
        (await visitor.locator("[data-guest-child-monthly]").count()) === 0,
      );

      const a = await adminTransfers(w, "adminA");
      const settings = await openFold(a, "settings");
      await settings.locator("[data-new-setting]").click();
      const form = settings.locator("[data-setting-form]");
      await form.locator("select").first().selectOption(w.s.org.id);
      await form.locator('input[autocomplete="off"]').first().fill("SN-ACC-7741");
      await form.locator('input[name="fee"]').first().check();
      for (const [group, first] of [
        ["preparers", "d•••"],
        ["approvers", "c•••"],
        ["confirmers", "e•••"],
      ]) {
        const person = form.locator(`[data-group="${group}"] label`, { hasText: first });
        w.check(`${group}: one person answers to ${first}`, (await person.count()) === 1);
        await person.locator("input").check();
      }
      await form.locator("select").last().selectOption(lastMonth());
      await form
        .locator('input[autocomplete="off"]')
        .last()
        .fill("الجهة الميدانية للبروفة وأشخاصها");
      await form.locator('button[type="submit"]').click();
      const proposed = settings.locator('[data-setting="proposed"]', { hasText: w.s.org.name });
      await proposed.waitFor();
      w.check(
        "admin A cannot activate her own proposal",
        (await proposed.locator('[data-reason-step="activate"]').count()) === 0,
        await said(proposed),
      );
      const p = w.s.people;
      const readSetting = async () =>
        (
          await w.sql`select id, status, country_code, fee_policy, bank_account_ref, proposed_by, decided_by,
                             preparers::text[], approvers::text[], confirmers::text[], start_month::text
                        from public.transfer_settings where org_id = ${w.s.org.id}`
        )[0];
      const row = await readSetting();
      w.row("the database holds the proposal and its three people", row, {
        status: "proposed",
        country_code: COUNTRY,
        fee_policy: "wamy_bears",
        bank_account_ref: "SN-ACC-7741",
        proposed_by: p.adminA.id,
        decided_by: null,
        preparers: [p.preparer.id],
        approvers: [p.approver.id],
        confirmers: [p.confirmer.id],
        start_month: `${lastMonth()}-01`,
      });

      await visitor.reload();
      await closed.waitFor();
      w.check("a proposal alone opens nothing", await closed.isVisible());

      const b = await adminTransfers(w, "adminB");
      const theirs = await openFold(b, "settings");
      const waiting = theirs.locator('[data-setting="proposed"]', { hasText: w.s.org.name });
      await withReason(waiting, "activate", "راجعت الجهة وأشخاصها الثلاثة");
      const without = theirs.locator('[data-refusal="person_without_mfa"]');
      await without.waitFor();
      w.check(
        "activation is refused while a named person has no second factor",
        /لم يفعّل التحقّق بخطوتين/.test(await said(without)),
        await said(without),
      );
      w.row("and the setting stays proposed", await readSetting(), { status: "proposed" });

      await Promise.all(["preparer", "confirmer"].map((k) => teamEnters(w, k)));
      await theirs.locator('[data-reason-form="activate"] button[type="submit"]').click();
      await theirs.locator('[data-setting="active"]', { hasText: w.s.org.name }).waitFor();
      w.row("admin B activated it in the database", await readSetting(), {
        status: "active",
        proposed_by: p.adminA.id,
        decided_by: p.adminB.id,
      });
      w.s.setting = row.id;

      await visitor.reload();
      await visitor.locator("[data-guest-child-monthly]").waitFor();
      w.check(
        "now the child page takes a first month from a visitor",
        (await closed.count()) === 0,
      );
    },
  },
  {
    name: "2a. a visitor pays a first month on behalf of her mother",
    async run(w) {
      const child = w.s.children.mother;
      const email = `mariama.${w.s.run}@e2e.invalid`;
      const page = await w.on("visitor", PHONE);
      await page.goto(`${w.base}/orphans/${child.id}`);
      const why = page.locator("[data-dedication-choice]");
      await why.locator("summary").click();
      await why.getByLabel("عن والدتي").check();
      w.check(
        "the choice is written on the closed line",
        (await said(why.locator("[data-dedication-value]"))) === "عن والدتي",
      );
      const pay = page
        .locator("[data-guest-child-monthly]")
        .getByRole("button", { name: "ادفع الشهر الأوّل" });
      await pay.click();
      await page.waitForURL(/\/support\/thanks\?g=/);
      const guest = new URL(page.url()).searchParams.get("g");
      const headline = page.locator("[data-thanks-headline]");
      await headline.waitFor();
      w.check(
        "before the provider confirms, nothing is called paid",
        (await headline.getAttribute("data-thanks-headline")) === "pending",
      );
      const readGuest = async () =>
        (
          await w.sql`select g.*, d.relation from public.guest_supports g
                       left join public.gift_dedications d on d.guest_support_id = g.id
                      where g.id = ${guest}`
        )[0];
      const start = await readGuest();
      w.row("the started support is stored with its dedication", start, {
        kind: "child_monthly",
        status: "pending_payment",
        orphan_id: child.id,
        country_code: COUNTRY,
        relation: "mother",
      });
      w.note(
        "provider events for a payment, a failure, a renewal, a refund, a pause and a resume",
        "sent as the provider sends them: signed with the test secret, through the real webhook route",
      );
      await providerEvent(w.cfg, w.base, {
        id: `evt_${guest}_1`,
        kind: "payment.succeeded",
        guest_support_id: guest,
        checkout_id: start.provider_checkout_id,
        payment_id: `pay_${guest}_1`,
        subscription_id: `sub_${guest}`,
        customer_id: `cus_${guest}`,
        email,
        amount: Number(start.amount),
        currency: start.currency,
        next_charge_at: inDays(30),
        subscription_status: "active",
      });
      await page.locator('[data-thanks-headline="paid"]').waitFor();
      const paid = await readGuest();
      w.row("the payment is on the row", paid, { status: "paid", paid_currency: "USD" });
      const text = await said(page.locator("main"));
      w.check("the receipt number on screen is the stored one", text.includes(paid.receipt_no));
      w.check(
        "the thanks page says whose gift it is",
        (await said(page.locator("[data-dedication-line]"))) === "هذا العطاء عن والدتك",
        await said(page.locator("[data-dedication-line]")),
      );
      w.check("the child is not named before the claim", !text.includes(child.name));

      const claim = page.locator("[data-guest-claim]");
      const since = Date.now();
      await claim
        .getByRole("button", { name: /أرسل|رمز/ })
        .first()
        .click();
      await page.locator("#claim-code").fill(await mailCode(w.cfg, email, since));
      await claim.locator('button[type="submit"]').click();
      await page.locator('a[href="/workspaces"]').waitFor();
      const claimed = await readGuest();
      const [sp] = await w.sql`
        select s.id, s.status, s.orphan_id, s.sponsor_id, u.email
          from public.sponsorships s join auth.users u on u.id = s.sponsor_id
         where s.id = ${claimed.sponsorship_id}`;
      w.row(
        "claimed into a new account as a monthly sponsorship",
        { ...claimed, ...sp },
        {
          status: "active",
          orphan_id: child.id,
          email,
          relation: "mother",
        },
      );
      w.s.guest = { id: guest, sponsorship: sp.id, receipt: paid.receipt_no, email };
      w.s.people.mariama = { key: "mariama", id: sp.sponsor_id, email };

      await page.goto(`${w.base}/dashboard`);
      await page.getByText(child.name).first().waitFor();
      await page.getByText("هذا العطاء عن والدتك").first().waitFor();
      w.check("her dashboard names the child and keeps the dedication", true);
      await w.shot(page, "2-mother-dashboard-phone");
    },
  },
  {
    name: "2b. a registered sponsor, and a renewal that fails then recovers",
    async run(w) {
      const page = await w.on("sponsor", PHONE);
      await fakeProviderSite(page);
      await signInByMail(w.cfg, w.base, page, w.s.people.sponsor.email, "/dashboard");
      w.s.kids = {};
      for (const [key, event] of [
        ["renewal", { occurred_at: `${lastMonth()}-20T09:00:00.000Z` }],
        ["held", { next_charge_at: inDays(2) }],
        ["refund", { next_charge_at: inDays(28) }],
      ]) {
        const child = w.s.children[key];
        await page.goto(`${w.base}/orphans/${child.id}`);
        const start = page.getByRole("button", { name: "ابدأ الكفالة", exact: true });
        await start.waitFor();
        await start.click();
        await page.waitForURL(/fake_checkout=/);
        const [sp] = await w.sql`
          select s.id, s.status, s.amount, s.currency, p.provider_checkout_id
            from public.sponsorships s join public.sponsorship_payments p on p.sponsorship_id = s.id
           where s.orphan_id = ${child.id} and s.sponsor_id = ${w.s.people.sponsor.id}`;
        w.row(`${child.name}: started, waiting for the payment`, sp, { status: "pending_payment" });
        w.s.kids[key] = { sponsorship: sp.id, amount: Number(sp.amount) };
        await providerEvent(w.cfg, w.base, {
          id: `evt_${sp.id}_1`,
          kind: "payment.succeeded",
          sponsorship_id: sp.id,
          checkout_id: sp.provider_checkout_id,
          payment_id: `pay_${sp.id}_1`,
          subscription_id: `sub_${sp.id}`,
          customer_id: `cus_${sp.id}`,
          email: w.s.people.sponsor.email,
          amount: Number(sp.amount),
          currency: sp.currency,
          subscription_status: "active",
          ...event,
        });
      }
      w.note(
        `the first payment of ${w.s.children.renewal.name} is dated last month (occurred_at of its event)`,
        "a renewal needs an earlier month, and nobody can wait a month",
      );
      const { sponsorship, amount } = w.s.kids.renewal;
      const months = async () =>
        (
          await w.sql`select status, to_char(period_start, 'YYYY-MM') as month, amount::float
                        from public.sponsorship_payments where sponsorship_id = ${sponsorship}
                       order by period_start, created_at`
        ).map((r) => `${r.month} ${r.status} ${r.amount}`);
      w.check(
        "the first month is stored in last month",
        JSON.stringify(await months()) === JSON.stringify([`${lastMonth()} paid ${amount}`]),
        await months(),
      );

      const renewal = (n, event) =>
        providerEvent(w.cfg, w.base, {
          id: `evt_${sponsorship}_${n}`,
          sponsorship_id: sponsorship,
          subscription_id: `sub_${sponsorship}`,
          customer_id: `cus_${sponsorship}`,
          email: w.s.people.sponsor.email,
          amount,
          currency: "USD",
          ...event,
        });
      await renewal(2, {
        kind: "payment.failed",
        payment_id: `pay_${sponsorship}_2`,
        subscription_status: "past_due",
        failure_reason: "card_declined",
      });
      await page.goto(`${w.base}/dashboard`);
      const update = page.getByRole("button", { name: "حدّث بطاقتك" });
      await update.first().waitFor();
      await page.waitForLoadState("networkidle").catch(() => {});
      w.check("one button «حدّث بطاقتك» on the whole page", (await update.count()) === 1, {
        count: await update.count(),
      });
      const strip = page.locator('section[aria-labelledby="action-strip"]');
      const lines = await strip.locator("li").count();
      const card = await said(strip);
      w.check("one card asks for one thing", lines === 1, { lines, card });
      w.check(
        "it names the child and the month that failed",
        card.includes(`لم يكتمل دفع كفالة ${w.s.children.renewal.name}`),
        card,
      );
      const [late] = await w.sql`
        select provider_status, to_char(past_due_month, 'YYYY-MM') as m
          from public.sponsorship_billing where sponsorship_id = ${sponsorship}`;
      w.row("the database holds the same month as past due", late, {
        provider_status: "past_due",
        m: thisMonth(),
      });
      await w.shot(page, "3-card-failed-phone");

      await update.click();
      await page.waitForURL(/^https:\/\/fake\.invalid\/portal/);
      const [opened] = await w.sql`
        select count(*)::int as n from public.audit_log
         where action = 'billing.portal_opened' and entity_id::text = ${sponsorship}`;
      w.check(
        "the button opens the provider's card page, and the opening is logged",
        opened.n === 1,
      );

      await renewal(3, {
        kind: "subscription.charged",
        payment_id: `pay_${sponsorship}_3`,
        subscription_status: "active",
        next_charge_at: inDays(29),
      });
      await page.goto(`${w.base}/dashboard`);
      await page.getByText(w.s.children.renewal.name).first().waitFor();
      await page.waitForLoadState("networkidle").catch(() => {});
      w.check("the button is gone once the month is paid", (await update.count()) === 0);
      const after = await months();
      w.check(
        "the recovered renewal lands in its own month",
        after.filter((x) => x.includes(" paid ")).join() ===
          [`${lastMonth()} paid ${amount}`, `${thisMonth()} paid ${amount}`].join(),
        after,
      );
    },
  },
];

async function main() {
  const { playwright } = requireDeps(["playwright"]);
  startWatchdog("e2e-gift-month", 15);
  const cfg = config();
  const browser = await playwright.chromium.launch();
  const w = world({ cfg, browser, base: baseUrl(), shots: process.env.GIFT_MONTH_SHOTS });
  const t0 = Date.now();
  try {
    for (const step of STEPS) {
      console.log(`\n${step.name}`);
      await step.run(w);
    }
  } finally {
    await w.close();
    await browser.close();
  }
  console.log("\nset directly, with its reason:");
  for (const f of w.facts) console.log(`  - ${f.what}\n      ${f.why}`);
  console.log(`\n${w.passed} checks passed in ${Math.round((Date.now() - t0) / 1000)}s`);
  if (w.failures.length) {
    console.error(`✗ ${w.failures.length} failed:\n  ${w.failures.join("\n  ")}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error(`✗ e2e-gift-month: ${e.stack ?? e}`);
    process.exit(1);
  });
