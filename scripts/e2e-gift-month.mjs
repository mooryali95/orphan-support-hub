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

/** لوحة التحويلات عند فريق الدولة، في «بيانات الدولة». */
async function teamTransfers(w, key) {
  const page = await w.on(key);
  await page.goto(`${w.base}/country-data`);
  const fold = page.locator("[data-team-transfers]");
  await fold.waitFor();
  const board = page.locator("[data-transfer-board]");
  await page.waitForLoadState("networkidle").catch(() => {});
  if (!(await fold.evaluate((d) => d.open))) await fold.locator("> summary").click();
  await board.waitFor();
  return page;
}

/** دالّة خادمٍ حقيقية تُنادى من صفحة صاحبها وبجلسته: ما يفعله من لا يعرض له الزرّ. */
const asks = (page, name, data) =>
  page.evaluate(
    async ([name, data]) => {
      const m = await import(/* @vite-ignore */ "/src/lib/transfers.functions.ts");
      try {
        const r = await m[name]({ data });
        return r.ok ? "ok" : (r.error ?? r.code ?? "refused");
      } catch (e) {
        return `threw ${e.message}`;
      }
    },
    [name, data],
  );
/** دالّة قاعدةٍ تُنادى بجلسة صاحبها مباشرةً، بلا خادم التطبيق. */
const asksDb = (page, fn, args) =>
  page.evaluate(
    async ([fn, args]) => {
      const { supabase } = await import(/* @vite-ignore */ "/src/integrations/supabase/client.ts");
      const { data, error } = await supabase.rpc(fn, args);
      return error ? error.message : data?.ok ? "ok" : (data?.code ?? data?.error ?? "refused");
    },
    [fn, args],
  );

/** المبلغ المكتوب في عنصر، رقماً. */
const amountIn = async (locator) =>
  Number((await said(locator)).replace(/[^\d.]/g, "").replace(/\.$/, ""));

/** كشف المزوّد: يُختار فيُراجع، وتُعاد الشاشة قبل الحفظ. */
async function pickStatement(page, rows) {
  const fold = await openFold(page, "import");
  const box = fold.locator("[data-settlement-import]");
  const csv = ["payment_ref,currency,gross,fee,net,settled_on,payout_ref", ...rows].join("\n");
  await box.locator('input[type="file"]').setInputFiles({
    name: "settlement.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`${csv}\n`),
  });
  await box.locator("[data-checked]").waitFor();
  return box;
}
const statementRow = (ref, gross, fee) =>
  `${ref},USD,${gross.toFixed(2)},${fee.toFixed(2)},${(gross - fee).toFixed(2)},${today()},po_${ref.slice(-6)}`;

/** صورة إيصالٍ مختلفة لكلّ طفل، كما تخرج من هاتف. */
const slipPhoto = async (page, text) => {
  const data = await page.evaluate((text) => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 1200;
    const g = c.getContext("2d");
    g.fillStyle = "#f7f3ea";
    g.fillRect(0, 0, 900, 1200);
    g.fillStyle = "#222";
    g.font = "600 54px sans-serif";
    g.textAlign = "center";
    text.split("|").forEach((line, i) => g.fillText(line, 450, 260 + i * 120));
    return c.toDataURL("image/jpeg", 0.85).split(",")[1];
  }, text);
  return { name: "slip.jpg", mimeType: "image/jpeg", buffer: Buffer.from(data, "base64") };
};

const next = (page, act) => page.locator(`[data-transfer-next="${act}"]`);
const totalOn = (page) => amountIn(page.locator("[data-transfer-sums] [data-total]"));
/** التحويل من قائمة التحويلات في اللوحة. */
async function openBatch(page, no) {
  await page.locator(`[data-open-batch="${no}"]`).click();
  await page.locator("[data-transfer-batch]").waitFor();
}
/** أوّل تحويلٍ للجهة كما في القاعدة، ومجموعه محسوباً من أسطره. */
const batchRow = async (w, nth = 0) =>
  (
    await w.sql`
      select b.id, b.batch_no, b.status, b.total::float, b.prepared_by, b.authorised_by, b.bank_ref, b.closed_at,
             b.received_amount::float, b.received_currency, b.lines_hash,
             (select count(*)::int from public.transfer_batch_lines l where l.batch_id = b.id) as lines,
             (select sum(sent_amount)::float from public.transfer_batch_lines l where l.batch_id = b.id) as sum,
             (select count(*)::int from public.disbursements d where d.batch_id = b.id) as rows,
             (select count(*)::int from public.disbursements d where d.batch_id = b.id
                 and d.status = 'delivered') as delivered
        from public.transfer_batches b where b.org_id = ${w.s.org.id} order by b.created_at`
  )[nth];
const firstBatch = (w) => batchRow(w, 0);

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
        ["approvers", "b•••"],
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
                             preparers::text[], confirmers::text[],
                             (select array_agg(a::text order by a::text) from unnest(approvers) a) as approvers, start_month::text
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
        confirmers: [p.confirmer.id],
        approvers: [p.approver.id, p.adminB.id].sort(),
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
  {
    name: "3a. the provider's statement, previewed then saved",
    async run(w) {
      const { kids, guest } = w.s;
      const page = await teamTransfers(w, "preparer");
      const rows = [
        statementRow(`pay_${guest.id}_1`, 50, 1.75),
        statementRow(`pay_${kids.renewal.sponsorship}_1`, 60, 2.1),
        statementRow(`pay_${kids.renewal.sponsorship}_3`, 60, 2.1),
        statementRow(`pay_${kids.held.sponsorship}_1`, 45, 1.6),
        statementRow(`pay_nobody_${w.s.run}`, 25, 1),
      ];
      const proofs = async () =>
        w.sql`select z.gross::float, z.fee::float, z.recorded_by from public.payment_settlements z
               left join public.sponsorship_payments p on p.id = z.payment_id
               left join public.sponsorships s on s.id = p.sponsorship_id
               left join public.guest_supports g on g.id = z.guest_support_id
               join public.orphans o on o.id = coalesce(s.orphan_id, g.orphan_id)
              where o.org_id = ${w.s.org.id} order by z.gross`;
      const box = await pickStatement(page, rows);
      w.check(
        "the preview counts four good rows of five",
        (await box.locator("[data-checked]").getAttribute("data-checked")) === "4",
        await said(box.locator("[data-checked]")),
      );
      w.check(
        "and names the one it does not know",
        (await box.locator("[data-settlement-row]").count()) === 1 &&
          (await box.locator('[data-settlement-row="source_unknown"]').count()) === 1,
      );
      w.check("a preview stores nothing", (await proofs()).length === 0);
      await box.locator("[data-save-csv]").click();
      await box.locator("[data-save-csv]").waitFor({ state: "detached" });
      const saved = await proofs();
      w.check(
        "saving stores the four, written by the preparer",
        saved.length === 4 && saved.every((r) => r.recorded_by === w.s.people.preparer.id),
        saved,
      );
      const celia = await adminTransfers(w, "approver");
      const hers = await pickStatement(celia, [
        statementRow(`pay_${kids.refund.sponsorship}_1`, 35, 1.2),
      ]);
      await hers.locator("[data-save-csv]").click();
      await hers.locator("[data-save-csv]").waitFor({ state: "detached" });
      w.check(
        "a fifth row is written by the approver herself",
        (await proofs()).filter((r) => r.recorded_by === w.s.people.approver.id).length === 1,
      );
    },
  },
  {
    name: "3b. prepare, a child on hold, submit",
    async run(w) {
      const { people, children, org } = w.s;
      const dina = await teamTransfers(w, "preparer");
      const card = dina.locator(`[data-transfer-org="${org.id}"]`);
      await card.locator("[data-prepare]").click();
      await next(dina, "submit").waitFor();
      const draft = await firstBatch(w);
      w.row("the draft holds five paid months", draft, {
        status: "draft",
        lines: 5,
        total: 250,
        sum: 250,
        prepared_by: people.preparer.id,
      });
      const read = await totalOn(dina);
      w.check("the preparer reads the same sum", read === draft.sum, read);
      w.s.batch = { id: draft.id, no: draft.batch_no };

      const badr = await adminTransfers(w, "adminB");
      await openBatch(badr, draft.batch_no);
      const line = badr.locator("[data-transfer-line]", { hasText: children.held.name });
      await line.locator('[data-reason-step="hold"]').click();
      const hold = line.locator('[data-reason-form="hold"]');
      await hold.locator("select").last().selectOption("safeguarding");
      await hold.locator("input, textarea").last().fill("بلاغ حماية قيد المتابعة");
      await hold.locator('button[type="submit"]').click();
      await hold.waitFor({ state: "detached" });
      const [held] = await w.sql`
        select reason, created_by, lifted_at from public.transfer_exclusions
         where orphan_id = ${children.held.id}`;
      w.row("the protection hold is stored, by the officer", held, {
        reason: "safeguarding",
        created_by: people.adminB.id,
        lifted_at: null,
      });

      await dina.reload();
      const fold = dina.locator("[data-team-transfers]");
      await dina
        .locator("[data-transfer-board]")
        .or(dina.locator("[data-team-transfers] > summary"))
        .first()
        .waitFor();
      await dina.waitForLoadState("networkidle").catch(() => {});
      if (!(await fold.evaluate((d) => d.open))) await fold.locator("> summary").click();
      await openBatch(dina, draft.batch_no);
      await next(dina, "refresh").getByRole("button").first().click();
      await next(dina, "submit").waitFor();
      const without = await firstBatch(w);
      w.row("after the refresh the held month is out", without, { lines: 4, total: 205, sum: 205 });
      const names = await said(dina.locator('[data-lines="rest"]'));
      w.check("and out of the list on screen", !names.includes(children.held.name));
      const seen = await said(dina.locator("[data-transfer-batch]"));
      w.check(
        "the preparer reads that a month stays out, and no cause",
        seen.includes(children.held.name) && !/حماية|بلاغ|محجوز|حجز/.test(seen),
        seen.match(/.{0,60}(حماية|بلاغ|محجوز|حجز).{0,60}/)?.[0],
      );
      const now = await totalOn(dina);
      w.check("the sum she submits is the sum in SQL", now === without.sum, now);
      await next(dina, "submit").getByRole("button").first().click();
      await next(dina, "wait_authorise").waitFor();
      w.row("submitted", await firstBatch(w), { status: "submitted", total: 205 });
      await w.shot(dina, "4-preparer-submitted");
    },
  },
  {
    name: "3c. two approvers: one is refused, the other authorises and records",
    async run(w) {
      const { people, children, batch } = w.s;
      const hash = (await firstBatch(w)).lines_hash;
      const dina = await w.on("preparer");
      w.check(
        "the preparer cannot authorise what she prepared",
        (await asks(dina, "authoriseTransfer", { id: batch.id, hash })) === "not_authorised",
      );

      const celia = await adminTransfers(w, "approver");
      await openBatch(celia, batch.no);
      await next(celia, "wait_authorise").waitFor();
      const why = await said(next(celia, "wait_authorise"));
      w.check(
        "the approver who wrote a statement row reads why she must not authorise",
        why.includes("شاركت في خطوةٍ سابقة من هذا التحويل"),
        why,
      );
      const plain = await said(celia.locator("[data-transfer-excluded]"));
      w.check(
        "an admin who is not the officer reads «review», never protection",
        plain.includes(children.held.name) && !plain.includes("حماية"),
        plain,
      );
      w.check(
        "and the server refuses her as well",
        (await asks(celia, "authoriseTransfer", { id: batch.id, hash })) === "same_person",
      );
      w.row("nothing moved", await firstBatch(w), { status: "submitted", authorised_by: null });

      const badr = await adminTransfers(w, "adminB");
      await openBatch(badr, batch.no);
      const sum = await totalOn(badr);
      await next(badr, "authorise").getByRole("button").first().click();
      const ask = badr.getByRole("alertdialog");
      const title = await said(ask.getByRole("heading"));
      w.check(
        "the last question names the sum and the organisation",
        title.includes("205") && title.includes(w.s.org.name),
        title,
      );
      await ask.getByRole("button").last().click();
      const record = badr.locator("[data-record-form]");
      await record.waitFor();
      w.row("authorised by the second approver", await firstBatch(w), {
        status: "authorised",
        authorised_by: people.adminB.id,
        total: sum,
      });
      w.check(
        "the other approver cannot record it",
        (await asks(celia, "recordTransfer", {
          id: batch.id,
          bankRef: `TRF-${w.s.run}`,
          amount: "205",
          on: today(),
        })) === "other_approver",
      );
      await record.locator("input").nth(0).fill(`TRF-${w.s.run}`);
      await record.locator("input").nth(1).fill("200");
      await record.locator('button[type="submit"]').click();
      await record.locator("[data-refusal]").waitFor();
      w.check("a bank amount that is not the total is refused", true);
      w.row("and nothing is recorded", await firstBatch(w), { status: "authorised", rows: 0 });
      await record.locator("input").nth(1).fill("205");
      await record.locator('button[type="submit"]').click();
      await next(badr, "wait_received").waitFor();
      w.row("the bank transfer is recorded, one row for each month", await firstBatch(w), {
        status: "recorded",
        bank_ref: `TRF-${w.s.run}`,
        rows: 4,
        total: 205,
      });
    },
  },
  {
    name: "3d. the organisation, on a phone",
    async run(w) {
      const { people, children, batch } = w.s;
      const page = await w.on("org", PHONE);
      await signInByMail(w.cfg, w.base, page, people.org.email, "/org");
      const box = page.locator(`[data-org-batch="${batch.no}"]`);
      await box.waitFor();
      const head = await said(box.locator("header"));
      w.check("the organisation reads the sum that was sent", head.includes("205"), head);
      const all = await said(page.locator("main"));
      w.check("and nothing about a hold or a cause", !/حماية الطفل قيد|بلاغ حماية|محجوز/.test(all));

      const hash = (await firstBatch(w)).lines_hash;
      const [first] =
        await w.sql`select id from public.disbursements where batch_id = ${batch.id} limit 1`;
      const refusals = {
        authorise: await asksDb(page, "transfer_batch_authorise", {
          _batch: batch.id,
          _hash: hash,
        }),
        confirm: await asksDb(page, "transfer_confirm_delivery", {
          _disbursement: first.id,
          _note: null,
        }),
        server: await asks(page, "confirmTransferDelivery", { row: first.id }),
      };
      w.check(
        "the organisation owner can neither authorise nor confirm her own money",
        Object.values(refusals).every((r) =>
          ["not_authorised", "not_found", "person_is_org", "mfa_required"].includes(r),
        ),
        refusals,
      );

      const form = box.locator("[data-received-form]");
      await form.locator('input[inputmode="decimal"]').fill("205");
      await form.locator('button[type="submit"]').click();
      await box.locator("[data-received]").waitFor();
      w.row("what arrived is in the database", await firstBatch(w), {
        received_amount: 205,
        received_currency: "USD",
      });

      const rows = await w.sql`
        select l.line_no, d.id, o.display_name as child, l.month::text, l.sent_amount::float as due
          from public.disbursements d join public.transfer_batch_lines l on l.disbursement_id = d.id
          join public.orphans o on o.id = d.orphan_id where d.batch_id = ${batch.id} order by l.line_no`;
      w.s.rows = rows;
      const shown = [];
      let reused = null;
      for (const [i, r] of rows.entries()) {
        const item = box.locator(`[data-org-row="${r.line_no}"]`);
        const handover = item.locator("[data-handover-form]");
        if (!(await handover.isVisible())) await item.locator("[data-row-toggle]").click();
        await handover.waitFor();
        shown.push(await said(item.locator("[data-row-toggle]")));
        if (i === 1) {
          await handover.locator("[data-camera]").setInputFiles(await slipPhoto(page, w.s.slip));
          await handover.locator('input[inputmode="decimal"]').fill(String(r.due));
          await handover.locator("[data-save-handover]").click();
          const no = handover.locator("[data-refusal]");
          await no.waitFor();
          reused = await no.getAttribute("data-refusal");
          w.check("the photo of another child's slip is refused", reused === "slip_reused", {
            reused,
            text: await said(no),
          });
          await w.shot(page, "5-organisation-slip-reused-phone");
        }
        const photo = `${r.child}|${r.month.slice(0, 7)}|${r.due} USD|${batch.no} / ${r.line_no}`;
        if (i === 0) w.s.slip = photo;
        await handover.locator("[data-camera]").setInputFiles(await slipPhoto(page, photo));
        await handover.locator("img").waitFor();
        await handover.locator('input[inputmode="decimal"]').fill(String(r.due));
        await handover.locator("[data-save-handover]").click();
        await box.locator(`[data-org-row="${r.line_no}"][data-state="sent"]`).waitFor();
      }
      const due = shown.map((t) =>
        Number(
          t
            .match(/(\d+(?:\.\d+)?) \$|\$ ?(\d+(?:\.\d+)?)/)
            ?.slice(1)
            .find(Boolean),
        ),
      );
      w.check(
        "the shares on the phone add up to the sum in SQL",
        due.reduce((a, b) => a + b, 0) === 205,
        shown,
      );
      const slips = await w.sql`
        select d.id, d.slip_path, d.handed_amount::float as handed, o.id as object, o.metadata->>'mimetype' as type
          from public.disbursements d left join storage.objects o
            on o.bucket_id = 'transfer-slips' and o.name = d.slip_path
         where d.batch_id = ${batch.id}`;
      w.check(
        "four slips are real files in storage, each under its own row",
        slips.length === 4 &&
          slips.every(
            (s) => s.object && s.type === "image/jpeg" && s.slip_path.startsWith(`${s.id}/`),
          ),
        slips,
      );
      w.check(
        "the handed amounts equal what was sent",
        slips.reduce((a, s) => a + s.handed, 0) === 205,
      );
      w.s.slips = slips.map((s) => ({ row: s.id, path: s.slip_path }));
      await w.shot(page, "5-organisation-phone");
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
