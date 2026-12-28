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
// وعلى بناء الإنتاج: BASE_URL خادم `node scripts/serve-worker.mjs`، وGIFT_MONTH_PAY_URL خادم التطوير.
// المزوّد التجريبي لا يعمل في الإنتاج عمداً (`fake.ts`، `paymentEnv`)، فما يمرّ به وحده يبقى على خادم
// التطوير: صفحات الدفع، وأحداث المزوّد، والمطابقة، و«تابع الكفالة». وكلّ ما عداه على ناتج البناء.
//
// On the production build: BASE_URL is `node scripts/serve-worker.mjs` and GIFT_MONTH_PAY_URL the
// dev server. The fake provider refuses production by design, so only what goes through it stays there.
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
  asked,
  config,
  COUNTRY,
  DESK,
  device,
  enrolSecondFactor,
  EXPECTED,
  ledger,
  mailCode,
  openDb,
  OTHER_COUNTRY,
  PEOPLE,
  PHONE,
  providerEvent,
  reconcile,
  seedAtCheckout,
  seedMonth,
  seedOldHome,
  signInByMail,
  still,
} from "./gift-month-kit.mjs";

/** عالم البروفة: متصفّحٌ واحد، وجهازٌ لكلّ شخص، وقراءة القاعدة، وسجلّ ما ثبت وما لم يثبت. */
export function world({ cfg, browser, base, pay = base, shots, state = {} }) {
  const sql = openDb(cfg);
  const book = ledger();
  const devices = new Map();
  const failures = [];
  const trouble = [];
  const w = {
    cfg,
    browser,
    /** التطبيق الذي يُختبر، و`pay` الخادم الذي فيه المزوّد التجريبي: واحدٌ إلا على بناء الإنتاج. */
    base,
    pay,
    trouble,
    sql,
    s: state,
    note: book.note,
    facts: book.facts,
    failures,
    passed: 0,
    print: (line) => console.log(line),
    /** ما يجب أن يكون: يُطبع، والمخالف يُجمع ولا يوقف ما بعده. */
    check(label, ok, seen) {
      if (ok) {
        w.passed += 1;
        this.print(`  ✓ ${label}`);
      } else {
        const line = seen === undefined ? label : `${label}: ${JSON.stringify(seen)}`;
        failures.push(line);
        this.print(`  ✗ ${line}`);
      }
      return Boolean(ok);
    },
    /** صفّ القاعدة مقارناً بحقوله المتوقّعة وحدها. */
    row(label, row, want) {
      const seen = Object.fromEntries(Object.keys(want).map((k) => [k, row?.[k] ?? null]));
      return this.check(label, JSON.stringify(seen) === JSON.stringify(want), seen);
    },
    /** جهاز شخص: يُفتح مرّةً ويبقى. */
    async on(key, size = DESK) {
      if (!devices.has(key)) {
        const saved = w.s.sessions?.[key];
        devices.set(
          key,
          await device(browser, base, {
            size,
            who: key,
            trouble,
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
    /** صفحةٌ كاملة، وعلى الهاتف معها ما تراه العين: أوّل الشاشة، ثم الموضع المقصود `at`. */
    async shot(page, name, at) {
      if (!shots) return;
      mkdirSync(shots, { recursive: true });
      const save = (part, options) =>
        page.screenshot({ path: join(shots, `${name}${part}.png`), ...options });
      if (page.viewportSize().width === PHONE.width) {
        if (at) {
          await at.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await save("-here");
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await save("-screen");
      }
      // ما يُحمَّل حين يُقترب منه (`NearView`) يُقترب منه أوّلاً، فلا يظهر مكانه فارغاً
      for (let i = 0; i < 6; i++) {
        const later = page.locator("[data-near-deferred]").first();
        if (!(await later.count())) break;
        await later.evaluate((el) => el.scrollIntoView()).catch(() => {});
        await still(page);
      }
      // من أعلى الصفحة: الترويسة الثابتة لا تقع في وسط اللقطة
      await page.evaluate(() => window.scrollTo(0, 0));
      await save("", { fullPage: true });
    },
    /** ما ساء في الطريق ولم يُنتظر، بلا تكرار. */
    unexpected() {
      const lines = trouble
        .filter((t) => !EXPECTED.some((x) => x.is(t)))
        .map((t) => `${t.who} ${t.at} [${t.kind}] ${t.text}`);
      return [...new Set(lines)];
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

/** من لا عامل ثانياً له: بريده ورمزه، على هاتفه. */
const signInAs = async (w, key, to) =>
  signInByMail(w.cfg, w.base, await w.on(key, PHONE), w.s.people[key].email, to);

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
  const known = form.locator("[data-people-known]");
  if (await known.count()) await known.check();
  await form.locator("input:not([type=checkbox]), textarea").last().fill(reason);
  await form.locator('button[type="submit"]').click();
}

/** بندُ طفلٍ في «اليوم» يُفتح كما يفتحه مدير: يبحث باسمه، ثم يضغط سطره الذي فيه `words`. */
async function openToday(w, key, name, words) {
  const page = await w.on(key);
  await page.goto(`${w.base}/admin?tab=today`);
  await page.locator("[data-row]").first().waitFor();
  await page.locator('input[type="search"]').fill(name);
  const row = page.locator("[data-row]", { hasText: words });
  await row.click();
  const sheet = page.getByRole("dialog");
  await sheet.waitFor();
  await still(page);
  // `still` تنظر في main، واللوحُ خارجه: ما فيه هيكلٌ ينتظر جوابه لم يُقرأ بعد
  await sheet.locator(".animate-pulse").first().waitFor({ state: "detached" });
  return { page, row, sheet };
}
/** أين التركيز الآن، بعد أن يستقرّ: نصّ ما هو فيه، أو `lost` إن وقع في الفراغ. */
async function focusedOn(page) {
  await page
    .waitForFunction(
      () => document.activeElement && document.activeElement !== document.body,
      null,
      {
        timeout: 3000,
      },
    )
    .catch(() => {});
  return page.evaluate(() => {
    const el = document.activeElement;
    return !el || el === document.body
      ? "lost"
      : (el.getAttribute("aria-label") ?? el.innerText ?? el.tagName).replace(/\s+/g, " ").trim();
  });
}

/** لوحة التحويلات عند فريق الدولة، في «بيانات الدولة». */
async function teamTransfers(w, key) {
  const page = await w.on(key);
  await page.goto(`${w.base}/country-data`);
  const fold = page.locator("[data-team-transfers]");
  await fold.waitFor();
  const board = page.locator("[data-transfer-board]");
  await still(page);
  if (!(await fold.evaluate((d) => d.open))) await fold.locator("> summary").click();
  await board.waitFor();
  return page;
}

/** الجهاز نفسه على خادمٍ آخر (`w.pay`): جلسته معه. لا يفعل شيئاً حين يكون الخادم واحداً. */
async function carry(page, to) {
  if (new URL(page.url()).origin === new URL(to).origin) return;
  const kept = await page.evaluate(() => ({ ...localStorage }));
  await page.goto(`${to}/robots.txt`);
  await page.evaluate((kept) => {
    for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v);
  }, kept);
}
/** وحدات المصدر لا تُستورد إلا من خادم التطوير: على بناء الإنتاج صفحةٌ جانبية للشخص نفسه بجلسته. */
const sides = new WeakMap();
async function side(w, page) {
  if (w.pay === w.base) return page;
  const kept = await page.evaluate(() => ({ ...localStorage }));
  let other = sides.get(page);
  if (!other) {
    other = await page.context().newPage();
    await other.goto(`${w.pay}/legal/terms`);
    await still(other);
    sides.set(page, other);
  }
  await other.evaluate((kept) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v);
  }, kept);
  return other;
}
async function inPage(w, page, run, args) {
  const here = await side(w, page);
  asked.add(here);
  try {
    return await here.evaluate(run, args);
  } finally {
    asked.delete(here);
  }
}

/** دالّة خادمٍ حقيقية تُنادى من صفحة صاحبها وبجلسته: ما يفعله من لا يعرض له الزرّ. */
const asks = (w, page, name, data) =>
  inPage(
    w,
    page,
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
/** دالّة قاعدةٍ تُنادى بجلسة صاحبها مباشرةً، بلا خادم التطبيق: جوابها، أو خطؤها. */
const dbSays = (w, page, fn, args) =>
  inPage(
    w,
    page,
    async ([fn, args]) => {
      const { supabase } = await import(/* @vite-ignore */ "/src/integrations/supabase/client.ts");
      const { data, error } = await supabase.rpc(fn, args);
      return { data, error: error?.message ?? null };
    },
    [fn, args],
  );
const asksDb = async (w, page, fn, args) => {
  const { data, error } = await dbSays(w, page, fn, args);
  return error ?? (data?.ok === false ? (data.code ?? "refused") : "ok");
};
/** ملفّ طفلٍ مكفول مقفل: يطلب مديرٌ فتحه، ويوافق عليه اثنان، ثم يُفتح. */
async function unlockChild(w, id) {
  const { data: request, error } = await dbSays(w, await w.on("adminA"), "admin_request_unlock", {
    _orphan: id,
    _op: "unlock",
    _patch: {},
    _reason: "قرارٌ مكتوب في ملف الطفل",
  });
  if (error) throw new Error(`admin_request_unlock: ${error}`);
  const steps = [
    ["adminB", "admin_approve_unlock"],
    ["adminC", "admin_approve_unlock"],
    ["adminA", "admin_apply_unlock"],
  ];
  const said = [];
  for (const [who, fn] of steps)
    said.push(await asksDb(w, await w.on(who), fn, { _request: request }));
  return said;
}
/** ملفّ الطفل يكتب فيه مديرٌ بجلسته، كما تفعل شاشته. */
const editChild = (w, page, id, patch) =>
  inPage(
    w,
    page,
    async ([id, patch]) => {
      const { supabase } = await import(/* @vite-ignore */ "/src/integrations/supabase/client.ts");
      const { error } = await supabase.from("orphans").update(patch).eq("id", id);
      return error?.message ?? "ok";
    },
    [id, patch],
  );
/** كم خطوةً تقول القاعدة إنها تنتظر صاحب الصفحة، وكم يقول رأس القسم. */
async function turnsOf(w, page) {
  const stored = await inPage(
    w,
    page,
    async () => {
      const { supabase } = await import(/* @vite-ignore */ "/src/integrations/supabase/client.ts");
      const { data } = await supabase.rpc("transfer_turns");
      return data.turns.map((t) => `${t.batch_no} ${t.turn}`);
    },
    null,
  );
  await still(page);
  const head = plain(await said(page.locator("[data-team-transfers] > summary")));
  const n = /خطوتان/.test(head) ? 2 : Number(head.match(/\d+/)?.[0] ?? /خطوة تنتظرك/.test(head));
  return { stored, head, same: n === stored.length };
}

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
/** اعتمادٌ ثم تسجيل ما أرسله البنك، بيد معتمدٍ واحد. */
async function sendBatch(w, page, batch, ref) {
  await openBatch(page, batch.batch_no);
  await next(page, "authorise").getByRole("button").first().click();
  await page.getByRole("alertdialog").getByRole("button").last().click();
  const record = page.locator("[data-record-form]");
  await record.locator("input").nth(0).fill(ref);
  await record.locator("input").nth(1).fill(String(batch.total));
  await record.locator('button[type="submit"]').click();
  await next(page, "wait_received").waitFor();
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

/** نصّ الصفحة بلا ما يُستثنى: لمقارنة ما يراه الشخص قبل أمرٍ وبعده. */
async function pageText(page, skip = []) {
  await still(page);
  return page.locator("main").evaluate((main, skip) => {
    const copy = main.cloneNode(true);
    for (const x of skip) for (const el of copy.querySelectorAll(x)) el.remove();
    return copy.textContent
      .replace(/[\u2066-\u2069\u200e\u200f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }, skip);
}
/** الجمل التي قد يُفهم منها سببٌ لإيقاف الخصم. تُقارن بصفحة طفلٍ آخر لم يُحجز شهره. */
const hints = async (page) => {
  await still(page);
  const text = (await page.locator("main").innerText()).replace(/[\u2066-\u2069\u200e\u200f]/g, "");
  return text
    .split("\n")
    .map((x) => x.trim())
    .filter((x) => /حماي|بلاغ|محجوز|حجز|مراجع|يُراجَع|تحقيق|سلامة/.test(x));
};
/** جلسة الجهاز كما حُفظت، صالحةً على `site` أيضاً: المتصفّح يفصل بين منفذين. */
const everywhere = (state, site) => {
  const { origin } = new URL(site);
  const has = (o) => o.localStorage.some((x) => /auth-token/.test(x.name));
  if (state.origins.some((o) => o.origin === origin && has(o))) return state;
  const other = state.origins.find(has);
  return {
    ...state,
    origins: [
      ...state.origins.filter((o) => o.origin !== origin),
      { origin, localStorage: other?.localStorage ?? [] },
    ],
  };
};
/** أوّل موضعٍ يختلف فيه نصّان: ما كان وما صار. */
function differs(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const from = Math.max(0, i - 40);
  return { was: a.slice(from, i + 80), is: b.slice(from, i + 80) };
}
const plain = (text) => text.replace(/[\u2066-\u2069\u200e\u200f\u064b-\u0652\u0670]/g, "");
/** جملةٌ تعد متبرّعاً بتحويلٍ أو تسليمٍ أو تقريرٍ قادم، لا التي تقول ما قُيّد وما لم يُقيَّد. */
const COMING = [
  /(التالي|القادم|المقبل|قريبا|لاحقا)[^.؟!]{0,30}(تحويل|تسليم|تقرير|مستند)/,
  /(التحويل|التسليم|التقرير|المستند) (القادم|التالي|المقبل)/,
  /(بانتظار|ننتظر|ينتظر) (ال)?(تحويل|تسليم|تقرير|مستند)/,
  /(^| )(سوف |سي|سن|ست)(حول|سلم|صل|رسل|نشر|كتب)/,
  /(تحويل|تسليم|تقرير|تقارير)[^.؟!]{0,40}(كل شهر|شهريا|خلال [^.]{0,20}(يوم|أيام|أسبوع)|في موعده|مجدول)/,
  // ولا أنّه وصل: التحويل في هذه الدولة لا يُقال للمتبرّعين بعد
  /وصله(م|ا) عطاؤك|\byour giving reached\b/i,
  /(كل شهر|شهرية?ا?) [^.؟!]{0,20}(تقرير|تقارير)/,
  /\bnext\b[^.?!]{0,30}\b(transfer|delivery|report|document)/i,
  /\bawaiting (the |its |your )?(transfer|delivery|report|document)/i,
  /\bwill (soon )?(be )?(sent|transferred|delivered|reach|arrive|receive|get a|get the)\b/i,
  /\b(transfer|delivery|report)s?\b[^.?!]{0,40}\b(soon|scheduled|expected|on (its|the) way|every month|each month|within \d+)/i,
  /\bmonthly (follow-up|reports?|updates?|delivery)\b/i,
];
const promises = (line) => COMING.some((r) => r.test(plain(line)));

/** ما يقرؤه صاحب الجهة وفريق الدولة خارج قسم التحويل نفسه. */
const quietScreens = async (w) => {
  const read = async (key, size, path, section, ready) => {
    const page = await w.on(key, size);
    await page.goto(`${w.base}${path}`);
    await page.locator(ready).waitFor();
    return pageText(page, [section]);
  };
  const [org, team] = await Promise.all([
    read(
      "org",
      PHONE,
      "/org",
      "[data-org-transfers]",
      '[data-org-transfers][data-transfer-state="ready"]',
    ),
    read("confirmer", DESK, "/country-data", "[data-team-transfers]", "[data-team-transfers]"),
  ]);
  return { org, team };
};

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
        adminEnters(w, "adminC"),
        // ومعهم من لا ينتظر أحداً: كلٌّ على جهازه
        teamEnters(w, "preparer"),
        signInAs(w, "sponsor", "/dashboard"),
        signInAs(w, "org", "/org"),
      ]);
      w.check(
        "an admin meets the second factor before the panel",
        gateA === "فعّل المصادقة الثنائية",
        gateA,
      );
      const factors = await w.sql`
        select count(*)::int as n from auth.mfa_factors f
         where f.status = 'verified' and f.user_id in ${w.sql(
           ["adminA", "adminB", "approver", "adminC"].map((k) => w.s.people[k].id),
         )}`;
      w.check("four verified factors are stored", factors[0].n === 4, factors[0]);

      const a = await w.on("adminA");
      await a.goto(`${w.base}/admin?tab=contacts`);
      const panel = a.locator("[data-sg-officers]");
      await panel.waitFor();
      const pick = panel.locator("select");
      await pick.locator("option").nth(1).waitFor({ state: "attached" });
      const offered = (await pick.locator("option").allInnerTexts()).map(plain);
      w.check(
        "she picks the officer from the admins who may hold it, by name and masked email",
        [PEOPLE.adminB, PEOPLE.approver, PEOPLE.adminC].every((p) =>
          offered.includes(`${p.name} (${p.at[0]}•••@e2e.invalid)`),
        ) && !offered.some((x) => x.includes(PEOPLE.adminA.name)),
        offered,
      );
      await w.shot(a, "1-officer-is-picked");
      await pick.selectOption(w.s.people.adminB.id);
      await panel.getByLabel("السبب").fill("مسؤول الحماية في الندوة");
      await panel.getByRole("button", { name: "كلّفه", exact: true }).click();
      const line = panel.locator("li", { hasText: PEOPLE.adminB.name });
      await line.getByText("سارية", { exact: true }).waitFor();
      w.check(
        "the screen names the officer, and asks nobody for an account number",
        !/[0-9a-f]{8}-[0-9a-f]{4}/.test(await said(panel)),
        await said(panel),
      );
      const [officer] = await w.sql`
        select granted_by, revoked_at from public.cc_safeguarding_officers
         where user_id = ${w.s.people.adminB.id}`;
      w.row("the database holds the officer, named by admin A", officer, {
        granted_by: w.s.people.adminA.id,
        revoked_at: null,
      });
      // ما بعد التسمية الأولى طلبٌ يقرّره مديرٌ ثالث: لا يُسحب آخر مسؤول، ولا يُسمّى آخر بضغطة واحد.
      w.check(
        "the only officer cannot be removed, and a second one is asked for",
        (await line.getByRole("button").count()) === 0 &&
          (await said(panel)).includes("كلّف مديراً ثانياً"),
        await said(panel),
      );
      await pick.selectOption(w.s.people.approver.id);
      await panel.getByLabel("السبب").fill("يغطّي غياب المسؤول");
      await panel.getByRole("button", { name: "اطلب تكليفه", exact: true }).click();
      const asks = panel.locator("[data-sg-asks]");
      await asks.getByText("أنت من طلبه").waitFor();
      const c = await w.on("adminC");
      await c.goto(`${w.base}/admin?tab=contacts`);
      const other = c.locator("[data-sg-asks]");
      await other.getByText("يغطّي غياب المسؤول").waitFor();
      await w.shot(c, "1-second-officer-is-asked-for");
      await other.getByLabel("سبب قرارك").fill("ننتظر تدريبها أوّلاً");
      await other.getByRole("button", { name: "ارفض", exact: true }).click();
      await other.waitFor({ state: "detached" });
      const [ask] = await w.sql`
        select requested_by, decided_by, decision from public.cc_safeguarding_officer_requests
         where subject = ${w.s.people.approver.id} order by requested_at desc limit 1`;
      w.row("a second admin decided the request, not the one who asked", ask, {
        requested_by: w.s.people.adminA.id,
        decided_by: w.s.people.adminC.id,
        decision: "rejected",
      });
    },
  },
  {
    name: "1b. the transfer setting, by two admins",
    async run(w) {
      const child = w.s.children.mother;
      const visitor = await w.on("visitor", PHONE);
      await visitor.goto(`${w.pay}/orphans/${child.id}`);
      const closed = visitor.locator("[data-support-not-open]");
      await closed.waitFor();
      await w.shot(visitor, "1-child-page-before-the-setting-phone", closed);
      w.check(
        "before the setting, a visitor reads that payments are not open here",
        (await said(closed)) === "لم يُفتح الدفع لهذا الطفل بعد. شاهد من يقبل كفالةً الآن",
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
      for (const [group, key] of [
        ["preparers", "preparer"],
        ["approvers", "approver"],
        ["approvers", "adminB"],
        ["confirmers", "confirmer"],
      ]) {
        const { name, at } = PEOPLE[key];
        const person = form.locator(`[data-group="${group}"] label`, { hasText: name });
        const read = (await person.count()) === 1 ? await said(person) : "";
        w.check(
          `${group}: ${name} is named once, with the masked email beside`,
          read.startsWith(`${name} ${at[0]}•••`),
          read,
        );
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
      await waiting.waitFor();
      const words = await said(waiting);
      w.check(
        "admin B reads who proposed it and whom he approves, each by name",
        ["adminA", "preparer", "approver", "adminB", "confirmer"].every((k) =>
          words.includes(PEOPLE[k].name),
        ),
        words,
      );
      await withReason(waiting, "activate", "راجعت الجهة وأشخاصها الثلاثة");
      const without = theirs.locator('[data-refusal="person_without_mfa"]');
      await without.waitFor();
      w.check(
        "activation is refused while a named person has no second factor",
        /لم يفعّل التحقّق بخطوتين/.test(await said(without)),
        await said(without),
      );
      w.row("and the setting stays proposed", await readSetting(), { status: "proposed" });

      await Promise.all([
        teamEnters(w, "confirmer"),
        // ومشرف دولةٍ أخرى، ومتبرّعةٌ لا شأن لها بهذا المسار: لما يُمنع لاحقاً
        teamEnters(w, "otherTeam"),
        signInAs(w, "stranger", "/dashboard"),
      ]);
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
      await page.goto(`${w.pay}/orphans/${child.id}`);
      const why = page.locator("[data-dedication-choice]");
      await why.locator("summary").click();
      await why.getByLabel("عن والدتي").check();
      w.check(
        "the choice is written on the closed line",
        (await said(why.locator("[data-dedication-value]"))) === "عن والدتي",
      );
      await w.shot(page, "2-visitor-child-page-phone", page.locator("[data-guest-child-monthly]"));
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
      await page.locator("[data-pending-amount]").waitFor();
      const waiting = await said(page.locator("main"));
      w.check(
        "while it waits: the amount, «لا تدفع مرّةً أخرى», and no way to a second payment",
        /\d/.test(await said(page.locator("[data-pending-amount]"))) &&
          waiting.includes("لا تدفع مرّةً أخرى") &&
          !waiting.includes("دعمٌ آخر") &&
          !waiting.includes("ألغِ الكفالة"),
        waiting,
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
      await providerEvent(w.cfg, w.pay, {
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
      await w.shot(page, "2-visitor-thanks-phone");

      const claim = page.locator("[data-guest-claim]");
      const since = Date.now();
      await claim
        .getByRole("button", { name: /أرسل|رمز/ })
        .first()
        .click();
      await page.locator("#claim-code").fill(await mailCode(w.cfg, email, since));
      await claim.locator('button[type="submit"]').click();
      const toImpact = page.locator('main a[href="/dashboard"]');
      await toImpact.waitFor();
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

      await toImpact.click();
      await page.getByText(child.name).first().waitFor();
      await page.getByText("هذا العطاء عن والدتك").first().waitFor();
      w.check("«شاهد أثرك» opens her dashboard, which names the child and the dedication", true);
      await w.shot(page, "2-mother-dashboard-phone");
    },
  },
  {
    beside: true,
    name: "2b. a registered sponsor, and a renewal that fails then recovers",
    async run(w) {
      const page = await w.on("sponsor", PHONE);
      await carry(page, w.pay);
      await fakeProviderSite(page);
      w.s.kids = {};
      for (const [key, event] of [
        ["renewal", { occurred_at: `${lastMonth()}-20T09:00:00.000Z` }],
        ["held", { next_charge_at: inDays(2) }],
        ["refund", { next_charge_at: inDays(28) }],
      ]) {
        const child = w.s.children[key];
        await page.goto(`${w.pay}/orphans/${child.id}`);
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
        await providerEvent(w.cfg, w.pay, {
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
        providerEvent(w.cfg, w.pay, {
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
      await page.goto(`${w.pay}/dashboard`);
      const update = page.getByRole("button", { name: "حدّث بطاقتك" });
      await update.first().waitFor();
      await still(page);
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
      const tile = page
        .locator('section[aria-labelledby="children-now"] li', {
          hasText: w.s.children.renewal.name,
        })
        .first();
      w.check(
        "the child's card says the same, not that the sponsorship has just begun",
        (await said(tile)).includes("تعذّر تحصيل كفالة"),
        await said(tile),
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
      await page.goto(`${w.pay}/dashboard`);
      await page.getByText(w.s.children.renewal.name).first().waitFor();
      await still(page);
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
      const [page, celia] = await Promise.all([
        teamTransfers(w, "preparer"),
        adminTransfers(w, "approver"),
      ]);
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
      const [quiet, dina] = await Promise.all([quietScreens(w), teamTransfers(w, "preparer")]);
      w.s.quiet = quiet;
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
      await still(dina);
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
        (await asks(w, dina, "authoriseTransfer", { id: batch.id, hash })) === "not_authorised",
      );

      const [celia, badr] = await Promise.all([
        adminTransfers(w, "approver"),
        adminTransfers(w, "adminB"),
      ]);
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
        (await asks(w, celia, "authoriseTransfer", { id: batch.id, hash })) === "same_person",
      );
      w.row("nothing moved", await firstBatch(w), { status: "submitted", authorised_by: null });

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
        (await asks(w, celia, "recordTransfer", {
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
      await page.goto(`${w.base}/org`);
      const box = page.locator(`[data-org-batch="${batch.no}"]`);
      await box.waitFor();
      const head = await said(box.locator("header"));
      w.check("the organisation reads the sum that was sent", head.includes("205"), head);
      await w.shot(page, "5-organisation-a-transfer-arrives-phone");
      const all = await said(page.locator("main"));
      w.check("and nothing about a hold or a cause", !/حماية الطفل قيد|بلاغ حماية|محجوز/.test(all));

      const hash = (await firstBatch(w)).lines_hash;
      const [first] =
        await w.sql`select id from public.disbursements where batch_id = ${batch.id} limit 1`;
      const refusals = {
        authorise: await asksDb(w, page, "transfer_batch_authorise", {
          _batch: batch.id,
          _hash: hash,
        }),
        confirm: await asksDb(w, page, "transfer_confirm_delivery", {
          _disbursement: first.id,
          _note: null,
        }),
        server: await asks(w, page, "confirmTransferDelivery", { row: first.id }),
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
          await handover.locator("img").waitFor();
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
  {
    name: "3e. who must not see, a refund after the transfer, and the confirmation",
    async run(w) {
      const { people, children, batch, rows, slips, kids } = w.s;
      const hash = (await firstBatch(w)).lines_hash;

      // مشرف دولةٍ أخرى بعامله الثاني: الرفض عن الدولة لا عن الجلسة.
      const hani = await w.on("otherTeam");
      await hani.goto(`${w.base}/country-data`);
      await hani.locator("[data-team-transfers]").waitFor();
      await still(hani);
      const his = await said(hani.locator("main"));
      w.check(
        "a team member of another country sees no batch, organisation or child of this one",
        ![batch.no, w.s.org.name, ...rows.map((r) => r.child)].some((x) => his.includes(x)),
      );
      const other = {
        read: await asks(w, hani, "getTransferBatch", { id: batch.id }),
        board: await asks(w, hani, "getTransferBoard", { country: COUNTRY }),
        slip: await asks(w, hani, "openTransferSlip", { row: rows[0].id }),
        confirm: await asks(w, hani, "confirmTransferDelivery", { row: rows[0].id }),
        authorise: await asks(w, hani, "authoriseTransfer", { id: batch.id, hash }),
      };
      w.check(
        "and the server answers him as if it did not exist",
        ["read", "board", "slip", "confirm"].every((k) => other[k] === "not_found") &&
          other.authorise === "not_authorised",
        other,
      );

      const iman = await w.on("stranger");
      await iman.goto(`${w.base}/dashboard`);
      const direct = await inPage(
        w,
        iman,
        async ({ path, row }) => {
          const { supabase } = await import(
            /* @vite-ignore */ "/src/integrations/supabase/client.ts"
          );
          const { data: who } = await supabase.auth.getUser();
          const bucket = supabase.storage.from("transfer-slips");
          const [file, link, list, open, table] = await Promise.all([
            bucket.download(path),
            bucket.createSignedUrl(path, 60),
            bucket.list(row),
            fetch(bucket.getPublicUrl(path).data.publicUrl),
            supabase.from("disbursements").select("id, slip_path").eq("id", row),
          ]);
          return {
            signedIn: Boolean(who.user),
            file: Boolean(file.data),
            link: Boolean(link.data?.signedUrl),
            list: list.data?.length ?? 0,
            open: open.status,
            table: table.data?.length ?? 0,
          };
        },
        { path: slips[0].path, row: slips[0].row },
      );
      w.check(
        "a signed in stranger cannot download, sign, list or open a slip, nor read its row",
        direct.signedIn &&
          !direct.file &&
          !direct.link &&
          direct.list === 0 &&
          direct.open >= 400 &&
          direct.table === 0,
        direct,
      );

      const refund = kids.refund;
      await providerEvent(w.cfg, w.pay, {
        id: `evt_${refund.sponsorship}_refund`,
        kind: "payment.refunded",
        sponsorship_id: refund.sponsorship,
        subscription_id: `sub_${refund.sponsorship}`,
        payment_id: `pay_${refund.sponsorship}_1`,
        refund_id: `re_${refund.sponsorship}`,
        amount: refund.amount,
        currency: "USD",
        refunded_amount: refund.amount,
        refunded_currency: "USD",
      });
      const [money] = await w.sql`
        select p.status, p.refunded_amount::float, d.status as handed
          from public.sponsorship_payments p join public.disbursements d on d.payment_id = p.id
         where p.sponsorship_id = ${refund.sponsorship}`;
      w.row("the refund lands on a month whose money already left", money, {
        status: "refunded",
        refunded_amount: refund.amount,
        handed: "transferred",
      });

      // المشرف الذي يؤكّد: جهازٌ جديد دخله بالبريد وحده.
      const emad = await w.on("confirmer-new-device");
      await signInByMail(w.cfg, w.base, emad, people.confirmer.email, "/country-data");
      await emad.locator("[data-team-transfers]").waitFor();
      const weak = {
        batch: await asks(w, emad, "getTransferBatch", { id: batch.id }),
        slip: await asks(w, emad, "openTransferSlip", { row: rows[0].id }),
        confirm: await asks(w, emad, "confirmTransferDelivery", { row: rows[0].id }),
        direct: await asksDb(w, emad, "transfer_confirm_delivery", {
          _disbursement: rows[0].id,
          _note: null,
        }),
      };
      w.check(
        "the same supervisor without his second factor is refused everywhere",
        Object.values(weak).every((x) => x === "mfa_required"),
        weak,
      );
      await w.forget("confirmer-new-device");

      const [page, celia] = await Promise.all([
        teamTransfers(w, "confirmer"),
        adminTransfers(w, "approver"),
      ]);
      const turns = page.locator("[data-transfer-turns] button");
      await turns.first().waitFor();
      await turns.filter({ hasText: batch.no }).click();
      await next(page, "confirm").waitFor();
      await openBatch(celia, batch.no);
      const screen = await said(celia.locator("[data-transfer-batch]"));
      const line = rows.find((r) => r.child === children.refund.name).line_no;
      const note = screen.match(/رُدّ بعد التحويل.{0,60}/)?.[0];
      w.check(
        "the administration reads the refund after the transfer, on its line, with its sum",
        note?.startsWith(`رُدّ بعد التحويل، وتتحمّله الندوة السطر ${line}: 35.00 $`),
        note ?? screen.slice(0, 400),
      );
      const before = await firstBatch(w);
      w.check(
        "and the sum that was sent has not moved, on screen or in SQL",
        (await totalOn(page)) === 205 && before.total === 205 && before.sum === 205,
        before,
      );
      const mine = page.locator('[data-lines="mine"]');
      const links = [];
      for (let left = rows.length; left > 0; left -= 1) {
        const item = mine.locator("[data-transfer-line]").first();
        const row = await item.getAttribute("data-row");
        await item.locator("[data-open-slip]").click();
        const picture = item.locator("[data-slip] img");
        await picture.waitFor();
        links.push(await picture.getAttribute("src"));
        if (left === rows.length) await w.shot(page, "6-confirmer-opens-a-slip");
        await item.locator("[data-confirm]:not([disabled])").click();
        await page
          .locator(`[data-lines="mine"] [data-row="${row}"]`)
          .waitFor({ state: "detached" });
      }
      w.check(
        "every slip was opened through its own signed link",
        new Set(links).size === rows.length &&
          links.every((x) => x.includes("/object/sign/transfer-slips/") && x.includes("token=")),
      );
      await next(page, "closed").waitFor();
      const [seen] = await w.sql`
        select count(*)::int as opened, count(distinct a.actor)::int as people from public.transfer_audit a
         where a.action = 'slip_open' and a.entity_id in
               (select id from public.transfer_batch_lines where batch_id = ${batch.id})`;
      w.row("each opening is logged once, by one person", seen, { opened: 4, people: 1 });
      const closed = await firstBatch(w);
      w.row("the batch is closed with every month delivered", closed, {
        delivered: 4,
        rows: 4,
        sum: 205,
      });
      w.check("its closing day is stored", closed.closed_at !== null);
      const left = await turnsOf(w, page);
      w.check(
        "the section's header counts the steps that still wait for him, and no more",
        left.same && !left.stored.some((x) => x.startsWith(batch.no)),
        left,
      );
      await w.shot(page, "7-batch-closed");
      const org = await w.on("org", PHONE);
      await org.goto(`${w.base}/org`);
      const done = org.locator("[data-org-transfers] details", { hasText: "تحويلاتٌ سابقة" });
      await done.locator("summary").click();
      const own = await said(done.locator("li", { hasText: batch.no }));
      w.check(
        "the organisation reads it as completed, with the same sum",
        own.includes("205"),
        own,
      );
    },
  },
  {
    name: "5a. the held child: the charge stops, and nobody is told why",
    async run(w) {
      const { children, kids, people } = w.s;
      const child = children.held;
      const { sponsorship, amount } = kids.held;
      const stop = async () =>
        (
          await w.sql`select t.state, s.status, t.stopped_at, t.released_at
                        from public.transfer_charge_stops t join public.sponsorships s on s.id = t.sponsorship_id
                       where s.id = ${sponsorship}`
        )[0];
      const told = async () =>
        w.sql`select kind, title, body from public.notifications
               where user_id = ${people.sponsor.id} order by created_at`;
      const noticesBefore = (await told()).length;

      const run = await reconcile(w.cfg, w.pay);
      w.check(
        "the reconcile route asked the provider to stop one charge, and it did",
        // مزوّدٌ غير مضبوط يُعدّ فشلاً، فلا يُتخطّى اشتراكٌ في صمت
        run.chargePauses?.done >= 1 && run.chargePauses.failed === 0,
        { chargeStops: run.chargeStops, chargePauses: run.chargePauses },
      );
      w.row("the stop is in the database, and the sponsorship is paused", await stop(), {
        state: "stopped",
        status: "paused",
      });
      await providerEvent(w.cfg, w.pay, {
        id: `evt_${sponsorship}_paused`,
        kind: "subscription.paused",
        sponsorship_id: sponsorship,
        subscription_id: `sub_${sponsorship}`,
        amount,
        currency: "USD",
        subscription_status: "paused",
      });

      const page = await w.on("sponsor", PHONE);
      await page.goto(`${w.base}/sponsorships/${kids.renewal.sponsorship}`);
      await page.locator("main").getByText(children.renewal.name).first().waitFor();
      const usual = await hints(page);
      await page.goto(`${w.base}/sponsorships/${sponsorship}`);
      const words = "أوقفنا الخصم الشهري لهذه الكفالة";
      const notice = page.locator("section", { has: page.getByRole("heading", { name: words }) });
      await notice.last().waitFor();
      const text = await said(notice.last());
      w.check(
        "the sponsor reads that nothing is charged and nothing is needed",
        text.includes("لا يُخصم منك شيء، ولا شيء مطلوب منك الآن، وما دفعته محفوظ في سجلّك."),
        text,
      );
      const held = await hints(page);
      const cause = held.filter((x) => !usual.includes(x));
      w.check(
        "and no cause: nothing about protection or review that another child's page does not say",
        cause.length === 0,
        cause,
      );
      w.check(
        "and no button to continue while the hold stands",
        (await page.getByRole("button", { name: "تابع الكفالة" }).count()) === 0,
      );
      await w.shot(page, "8-charge-stopped-phone");
      w.check("no message was sent about it", (await told()).length === noticesBefore);

      const quiet = await quietScreens(w);
      w.check("the organisation's page reads word for word as before", quiet.org === w.s.quiet.org);
      w.check("and so does the country team's page", quiet.team === w.s.quiet.team);
      const orgWords = await said((await w.on("org", PHONE)).locator("main"));
      const [team, badr] = await Promise.all([
        teamTransfers(w, "confirmer"),
        adminTransfers(w, "adminB"),
      ]);
      const teamWords = await said(team.locator("[data-team-transfers]"));
      w.check(
        "and neither reads the word hold, report or protection in their transfers",
        !/حماية الطفل ·|بلاغ|محجوز|موقوف/.test(orgWords) &&
          !/حماية|بلاغ|محجوز|موقوف/.test(teamWords),
        teamWords.match(/.{0,40}(حماية|بلاغ|محجوز|موقوف).{0,40}/)?.[0],
      );

      const holds = await openFold(badr, "holds");
      const item = holds.locator('[data-hold="child"]', { hasText: child.name }).first();
      await withReason(item, "lift", "انتهت المتابعة ولا مانع من الإرسال");
      await item.waitFor({ state: "detached" });
      const [hold] = await w.sql`
        select lifted_by from public.transfer_exclusions where orphan_id = ${child.id}`;
      w.row("the officer lifted the hold", hold, { lifted_by: people.adminB.id });
      const again = await reconcile(w.cfg, w.pay);
      w.check(
        "the next reconcile asks the provider for nothing",
        again.chargePauses?.done === 0,
        again.chargePauses,
      );
      w.row("the charge does not return by itself", await stop(), {
        state: "released",
        status: "paused",
      });

      await carry(page, w.pay);
      await page.goto(`${w.pay}/dashboard`);
      const strip = page.locator('section[aria-labelledby="action-strip"]');
      await strip.getByRole("button", { name: "تابع الكفالة" }).click();
      const ask = page.getByRole("dialog");
      const terms = await said(ask);
      w.check(
        "before she agrees she reads the sum and that the card may be charged now",
        terms.includes("45") && terms.includes("قد تُخصم بطاقتك الآن"),
        terms,
      );
      await ask.getByRole("button", { name: "نعم، تابعها" }).click();
      const back = page.locator("[data-just-resumed]");
      await back.waitFor();
      w.row("she continued it herself", await stop(), { state: "restarted", status: "active" });
      await providerEvent(w.cfg, w.pay, {
        id: `evt_${sponsorship}_resumed`,
        kind: "subscription.resumed",
        sponsorship_id: sponsorship,
        subscription_id: `sub_${sponsorship}`,
        amount,
        currency: "USD",
        subscription_status: "active",
        next_charge_at: inDays(30),
      });
      await strip.waitFor({ state: "detached" }).catch(() => {});
      w.check("nothing is left for her to do", (await strip.count()) === 0);
      const line = await said(back);
      w.check(
        "and the page keeps the line that her sponsorship runs again",
        line.includes(`عادت كفالة ${child.name} جارية`),
        line,
      );
    },
  },
  {
    name: "5b. her month goes in the next transfer, the bank sends it back, and it goes again",
    async run(w) {
      const { children, org, people } = w.s;
      const dina = await teamTransfers(w, "preparer");
      await dina.locator(`[data-transfer-org="${org.id}"] [data-prepare]`).click();
      await next(dina, "submit").getByRole("button").first().click();
      await next(dina, "wait_authorise").waitFor();
      const second = await batchRow(w, 1);
      w.row("the second batch holds her month alone", second, { lines: 1, total: 45, sum: 45 });

      const celia = await adminTransfers(w, "approver");
      await sendBatch(w, celia, second, `TRF-${w.s.run}-2`);

      const item = celia.locator('[data-transfer-line="1"]');
      await item.locator('[data-reason-step="return"]').click();
      const form = item.locator('[data-reason-form="return"]');
      await form.getByLabel("رقم التحويل في كشف البنك").fill(`RET-${w.s.run}`);
      await form.locator("input, textarea").last().fill("رقم الحساب مغلق في مصرف الجهة");
      await form.locator('button[type="submit"]').click();
      const told = celia.locator('[data-transfer-returns] [data-return="return"]');
      await told.waitFor();
      const money = async () =>
        (
          await w.sql`
            select r.state, r.amount::float, r.bank_ref, r.proposed_by, r.decided_by, d.status
              from public.transfer_returns r join public.disbursements d on d.id = r.disbursement_id
             where r.batch_id = ${second.id}`
        )[0];
      w.row(
        "the approver recorded what the bank sent back, for another to confirm",
        await money(),
        {
          state: "proposed",
          amount: 45,
          bank_ref: `RET-${w.s.run}`,
          proposed_by: people.approver.id,
          decided_by: null,
          status: "transferred",
        },
      );
      w.check(
        "and she cannot confirm it herself",
        (await told.locator("[data-reason-step]").count()) === 0,
        await said(told),
      );

      const emad = await teamTransfers(w, "confirmer");
      await emad.locator("[data-transfer-turns] button", { hasText: second.batch_no }).click();
      const back = emad.locator('[data-transfer-returns] [data-return="return"]');
      await withReason(back, "return-yes", "رأيت المبلغ في كشف حسابنا");
      await next(emad, "closed").waitFor();
      w.row("the confirmer saw it in the bank statement", await money(), {
        state: "confirmed",
        decided_by: people.confirmer.id,
        status: "returned",
      });
      const over = await batchRow(w, 1);
      w.check(
        "that transfer is closed, and its month was delivered to nobody",
        over.closed_at !== null && over.delivered === 0,
        over,
      );
      w.check("nothing of it waits for him", (await turnsOf(w, emad)).same);
      const page = await w.on("org", PHONE);
      await page.goto(`${w.base}/org`);
      const done = page.locator("[data-org-transfers] details", { hasText: second.batch_no });
      await done.locator("summary").click();
      const own = await said(done.locator("li", { hasText: second.batch_no }));
      w.check(
        "the organisation reads that this one went back to the bank, not that it is complete",
        own.includes("عاد"),
        own,
      );
      await w.shot(page, "9-organisation-transfer-went-back-phone", done);

      const again = await teamTransfers(w, "preparer");
      await again.locator(`[data-transfer-org="${org.id}"] [data-prepare]`).click();
      await next(again, "submit").waitFor();
      const line = await said(again.locator('[data-transfer-line="1"]'));
      w.check(
        "the same month waits again, and says it was sent before and came back",
        line.includes(children.held.name) && plain(line).includes("أرسلت من قبل وعادت"),
        line,
      );
      await next(again, "submit").getByRole("button").first().click();
      await next(again, "wait_authorise").waitFor();
      const third = await batchRow(w, 2);
      w.row("a third batch holds it", third, { status: "submitted", lines: 1, total: 45 });

      const her = await adminTransfers(w, "approver");
      await openBatch(her, third.batch_no);
      const why = await said(next(her, "wait_authorise"));
      w.check(
        "who asked for it back is told why she must not send it again",
        why.includes("شاركت في خطوةٍ سابقة من هذا التحويل"),
        why,
      );
      const badr = await adminTransfers(w, "adminB");
      await sendBatch(w, badr, third, `TRF-${w.s.run}-3`);
      w.row("another approver sent it", await batchRow(w, 2), {
        status: "recorded",
        authorised_by: people.adminB.id,
        rows: 1,
      });
      w.s.third = { id: third.id, no: third.batch_no };
    },
  },
  {
    name: "5c. it arrives at an odd rate: nothing closes until a fourth admin accepts it",
    async run(w) {
      const { children, people, third } = w.s;
      const amal = await w.on("adminA");
      await amal.goto(`${w.base}/admin?tab=payments`);
      const rates = amal.locator("[data-fx-rates]");
      await rates.locator("form").last().waitFor();
      await still(amal);
      const pair = rates.locator("td", { hasText: "USD/XOF" });
      // سعر اليوم من تشغيلٍ سابق على القاعدة نفسها يكفي: لا يُسجَّل اليوم مرّتين
      if ((await pair.count()) === 0) {
        const form = rates.locator("form").last();
        await form.getByLabel("إلى عملة").fill("XOF");
        await form.getByLabel("السعر", { exact: true }).fill("610");
        await form.getByLabel("المصدر").fill("نشرة البنك المركزي");
        await form.locator('button[type="submit"]').click();
      }
      await pair.first().waitFor();

      const page = await w.on("org", PHONE);
      await page.goto(`${w.base}/org`);
      const box = page.locator(`[data-org-batch="${third.no}"]`);
      const form = box.locator("[data-received-form]");
      await form.locator("select").selectOption("XOF");
      await form.locator('input[inputmode="decimal"]').fill("24000");
      await form.locator('button[type="submit"]').click();
      await box.locator("[data-received]").waitFor();
      const state = async () =>
        (await w.sql`select public.transfer_received_state(${third.id}) as state`)[0];
      w.row(
        "24,000 francs for 45 dollars is far from the rate, and is stored as unverified",
        await state(),
        {
          state: "unverified",
        },
      );
      const row = box.locator("[data-org-row]");
      const handover = row.locator("[data-handover-form]");
      if (!(await handover.isVisible())) await row.locator("[data-row-toggle]").click();
      await handover
        .locator("[data-camera]")
        .setInputFiles(await slipPhoto(page, `${children.held.name}|24000 XOF|${third.no}`));
      await handover.locator("img").waitFor();
      await handover.locator('input[inputmode="decimal"]').fill("24000");
      await handover.locator("[data-save-handover]").click();
      await box.locator('[data-org-row][data-state="sent"]').waitFor();
      await w.shot(page, "10-organisation-francs-phone", row);

      const emad = await teamTransfers(w, "confirmer");
      await openBatch(emad, third.no);
      await next(emad, "wait_accept").waitFor();
      w.check(
        "the confirmer has no button against a sum nobody has accepted",
        (await emad.locator("[data-confirm], [data-lines='mine']").count()) === 0,
      );
      const [handed] =
        await w.sql`select id from public.disbursements where batch_id = ${third.id}`;
      const refused = await asks(w, emad, "confirmTransferDelivery", { row: handed.id });
      w.check("and the server refuses him too", refused === "received_unverified", refused);
      w.row("so the batch stays open", await batchRow(w, 2), { delivered: 0, closed_at: null });

      const badr = await adminTransfers(w, "adminB");
      await openBatch(badr, third.no);
      await next(badr, "wait_accept").waitFor();
      w.check(
        "the approver who sent it cannot accept it",
        (await badr.locator('[data-reason-step="accept"]').count()) === 0,
      );

      const jamal = await adminTransfers(w, "adminC");
      await jamal.locator("[data-transfer-turns] button", { hasText: third.no }).click();
      const accept = next(jamal, "accept");
      await accept.waitFor();
      const facts = plain(await said(accept));
      w.check(
        "a fourth admin reads what was sent, what arrived, and both rates",
        // والفرق بالعملتين ونسبته، ومن كتب سعر المنصّة
        ["45.00", "24,000", "533.33", "610", "27,450", "3,450", "5.66", "12.6%", "أمل"].every((x) =>
          facts.includes(x),
        ),
        facts,
      );
      await w.shot(jamal, "11-fourth-admin-reads-both-rates");
      await withReason(accept, "accept", "قرأت إشعار البنك: وصل 24000 فرنك بعد رسوم المصرف الوسيط");
      await accept.waitFor({ state: "detached" });
      const [ok] = await w.sql`
        select received_ok_by, received_ok_reason is not null as reason, public.transfer_received_state(id) as state
          from public.transfer_batches where id = ${third.id}`;
      w.row("her acceptance and its reason are stored", ok, {
        received_ok_by: people.adminC.id,
        reason: true,
        state: "accepted",
      });

      const his = await teamTransfers(w, "confirmer");
      await his.locator("[data-transfer-turns] button", { hasText: third.no }).click();
      const line = his.locator('[data-lines="mine"] [data-transfer-line]');
      await line.locator("[data-open-slip]").click();
      await line.locator("[data-confirm]:not([disabled])").click();
      await next(his, "closed").waitFor();
      const closed = await batchRow(w, 2);
      w.check(
        "the month is confirmed against its slip, and the batch closes from the screens",
        closed.delivered === 1 && closed.rows === 1 && closed.closed_at !== null,
        closed,
      );
      const left = await turnsOf(w, his);
      w.check(
        "and nothing of this month waits for him any more",
        left.same && !left.stored.some((x) => x.startsWith(third.no)),
        left,
      );
      await w.shot(his, "12-second-batch-closed");
      await page.goto(`${w.base}/org`);
      const all = page.locator("[data-org-transfers] details", { hasText: third.no });
      await all.locator("summary").click();
      w.check(
        "the organisation has nothing left to do",
        (await page.locator("[data-org-batch]").count()) === 0,
      );
      await w.shot(page, "13-organisation-all-done-phone");
    },
  },
  {
    name: "5d. a child who moved and then left: the bank transfer, the older month, and the refund by two people",
    async run(w) {
      const { people, org, run } = w.s;
      // الشهر الذي قبل بداية تحويلات الجهة: دُفع عند جهةٍ لم يُفتح تحويلها
      const before = new Date(Date.parse(`${lastMonth()}-01T00:00:00Z`) - 12 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const came = { on: before, ref: `IN-${run}` };
      const old = await seedOldHome(w.sql, w.s, w.note, {
        child: { name: "سمية", need: 50 },
        charge: 188,
        currency: "SAR",
        since: before,
      });
      const child = old.kid;
      const money = async () =>
        (
          await w.sql`
            select s.status, p.status as payment, p.amount::float, p.currency, p.refunded_amount::float as refunded
              from public.sponsorships s left join public.sponsorship_payments p on p.sponsorship_id = s.id
             where s.id = ${old.sponsorship}`
        )[0];

      // حوالةٌ بعملة الدافع: يسجّلها مدير من كشف البنك، ويؤكّدها آخر
      const match = async (key) => {
        const page = await w.on(key);
        await page.goto(`${w.base}/admin?tab=transfers`);
        const row = page.locator(`[data-awaiting="${old.sponsorship}"]`);
        await row.getByRole("button").click();
        const form = page.locator("[data-transfer-recorded]");
        await form.waitFor();
        const seen = { state: await form.getAttribute("data-transfer-recorded"), text: "" };
        seen.text = plain(await said(form));
        await form.locator('input[type="number"]').fill("188");
        await form.locator('input[type="date"]').fill(came.on);
        await form.locator('input[dir="ltr"]').fill(came.ref);
        await form.locator("[data-record-transfer]").click();
        await page.getByRole("alertdialog").getByRole("button").last().click();
        await form.waitFor({ state: "detached" });
        return { page, row, ...seen, focus: await focusedOn(page) };
      };
      const first = await match("adminA");
      w.check(
        "the first admin reads the sum the sponsor pays in her own currency, and that a second admin confirms",
        first.state === "none" && /188/.test(first.text) && first.text.includes("يطابقه مديران"),
        first.text,
      );
      w.check(
        "recording starts nothing, and she is left where the list is",
        (await money()).status === "pending_payment" && first.focus !== "lost",
        { ...(await money()), focus: first.focus },
      );
      await first.row.getByRole("button").click();
      const hers = first.page.locator('[data-transfer-recorded="mine"]');
      await hers.waitFor();
      w.check(
        "she reads that it waits for another admin, and has no form to fill again",
        (await hers.locator("input").count()) === 0,
        await said(hers),
      );
      const second = await match("adminC");
      w.check(
        "the second is told that another recorded it, and is not told what",
        second.state === "other" && !second.text.includes(came.ref),
        second.text,
      );
      w.check("and is left where the list is", second.focus !== "lost", second.focus);
      w.row(
        "now the sponsorship runs, and the payment is in the sponsor's currency",
        await money(),
        {
          status: "active",
          payment: "paid",
          amount: 188,
          currency: "SAR",
          refunded: 0,
        },
      );

      const amal = await w.on("adminA");
      const edits = [
        ...(await unlockChild(w, child.id)),
        await editChild(w, amal, child.id, { org_id: org.id }),
        await editChild(w, amal, child.id, {
          status: "archived",
          exit_reason: "returned_to_family",
        }),
      ];
      const [file] = await w.sql`select org_id, status from public.orphans where id = ${child.id}`;
      w.check(
        "the child moved to this organisation, then left care",
        file.org_id === org.id && file.status === "archived",
        { edits, file },
      );

      // «اليوم»: البند يسمّي الطفل، ويقول ما يمنع الردّ، وأين يُحلّ
      const held = await openToday(w, "adminA", child.name, "غادر");
      await held.sheet.locator("[data-charge-hold-undecided]").waitFor();
      const refund = held.sheet.getByRole("button", { name: "نرد المبلغ وننهي الكفالة" });
      w.check(
        "the refund waits for the month paid before the move, and the screen says so",
        (await refund.isDisabled()) &&
          plain(await said(held.sheet)).includes("لا رد قبل أن يقال عما دفع قبل انتقال الطفل"),
        await said(held.sheet),
      );
      await w.shot(held.page, "14-refund-waits-for-the-older-month");
      await held.sheet.getByRole("link", { name: "افتح التحويلات" }).click();
      const ask = held.page.locator("[data-moved]", { hasText: child.name });
      await ask.waitFor();
      w.check(
        "the link opens the very list, with the month and its sum",
        /188/.test(await said(ask)) && (await said(ask)).includes(old.org.name),
        await said(ask),
      );
      await w.shot(held.page, "15-the-older-month");
      await withReason(ask, "moved-send", "سألنا الجهة الأولى: لم يُسلَّم له شيءٌ باليد");
      await held.page
        .locator('[data-moved="open"]', { hasText: child.name })
        .waitFor({ state: "detached" });
      w.check("her place on the page is kept", (await focusedOn(held.page)) !== "lost");

      const again = await openToday(w, "adminA", child.name, "غادر");
      await again.sheet.locator("textarea").fill("غادر الطفل قبل أن يُرسل ما دُفع له");
      await again.sheet.getByRole("button", { name: "نرد المبلغ وننهي الكفالة" }).click();
      await again.sheet.getByRole("button", { name: "نعم، أنهِها وردّ المبلغ" }).click();
      await again.sheet.waitFor({ state: "detached" });
      const landed = await focusedOn(again.page);
      w.check("after the decision she is on the queue, not nowhere", landed !== "lost", landed);
      w.row("the sponsorship ended, and nothing is refunded yet", await money(), {
        status: "completed",
        payment: "paid",
        refunded: 0,
      });

      // ما وصل بتحويلٍ يعود بتحويل: مديرٌ يسجّل ما خرج، ومديرٌ آخر يؤكّده من الكشف
      const back = await openToday(w, "adminA", child.name, "188");
      const out = `OUT-${run}`;
      await back.sheet.locator("#bank-refund-day").fill(today());
      await back.sheet.locator("#bank-refund-amount").fill("188");
      await back.sheet.locator("#bank-refund-reference").fill(out);
      await back.sheet.locator("#bank-refund-note").fill("حُوّل من حساب الندوة إلى حسابها");
      await w.shot(back.page, "16-refund-by-bank-transfer");
      await back.sheet.getByRole("button", { name: "سجّل الرد" }).click();
      await back.sheet.waitFor({ state: "detached" });
      w.check(
        "she returns to the same item, which now waits for another admin",
        (await focusedOn(back.page)).includes(child.name),
        await focusedOn(back.page),
      );
      w.row("still nothing is refunded", await money(), { payment: "paid", refunded: 0 });
      const mine = await openToday(w, "adminA", child.name, "188");
      w.check(
        "and she has no button to confirm her own record",
        plain(await said(mine.sheet)).includes("يؤكده مدير آخر") &&
          (await mine.sheet.getByRole("button", { name: "أؤكّد أنه خرج" }).count()) === 0,
        await said(mine.sheet),
      );
      const other = await openToday(w, "adminB", child.name, "188");
      w.check(
        "the second admin reads the sum, the date and the reference to look for",
        ["188", out].every((x) => other.sheet && x) &&
          (await said(other.sheet)).includes(out) &&
          /188/.test(await said(other.sheet)),
        await said(other.sheet),
      );
      await w.shot(other.page, "17-refund-second-admin");
      await other.sheet.locator("textarea").fill("رأيته في كشف الحساب");
      await other.sheet.getByRole("button", { name: "أؤكّد أنه خرج" }).click();
      await other.sheet.waitFor({ state: "detached" });
      w.check("and is not lost when the item closes", (await focusedOn(other.page)) !== "lost");
      w.row("the whole sum is refunded, in the currency she paid", await money(), {
        status: "completed",
        payment: "refunded",
        currency: "SAR",
        refunded: 188,
      });
      const [open] = await w.sql`
        select count(*)::int as n from public.money_issues where orphan_id = ${child.id} and status = 'open'
          and kind <> 'child_exit'`;
      w.check("no money question of this child is left open", open.n === 0, open);

      const ghada = await w.on("sponsor", PHONE);
      await ghada.goto(`${w.base}/sponsorships/${old.sponsorship}`);
      await ghada.getByRole("button", { name: /الأشهر الأقدم/ }).click();
      const line = ghada.locator("main").getByText("ورُدّ إليك كلّه");
      await line.waitFor();
      const own = plain(await said(line));
      w.check(
        "the sponsor reads on her phone that the month was refunded whole, in her currency",
        own.includes("188.00 ر.س.") && !/USD|SAR|50/.test(own),
        own,
      );
      await w.shot(ghada, "18-sponsor-refunded-phone", line);
      const told = await w.sql`
        select title, body from public.notifications
         where user_id = ${people.sponsor.id} and created_at > now() - interval '10 minutes'
           and (title || coalesce(body, '')) like ${`%${child.name}%`}`;
      w.check("and no message to her carries the child's name", told.length === 0, told);
    },
  },
  {
    name: "5e. less arrives than was sent, a child's share comes back short, and it closes to the cent",
    async run(w) {
      const { org, people, run } = w.s;
      const kids = await seedAtCheckout(w.sql, w.s, w.note, [
        { name: "بلال", need: 100 },
        { name: "سارة", need: 50 },
        { name: "علي", need: 35 },
      ]);
      const [big, mid, small] = kids;
      for (const k of kids)
        await providerEvent(w.cfg, w.pay, {
          id: `evt_${k.sponsorship}_1`,
          kind: "payment.succeeded",
          sponsorship_id: k.sponsorship,
          payment_id: `pay_${k.sponsorship}_1`,
          subscription_id: `sub_${k.sponsorship}`,
          customer_id: `cus_${k.sponsorship}`,
          email: people.sponsor.email,
          amount: k.need,
          currency: "USD",
          subscription_status: "active",
          next_charge_at: inDays(30),
        });
      const dina = await teamTransfers(w, "preparer");
      const box = await pickStatement(
        dina,
        kids.map((k) => statementRow(`pay_${k.sponsorship}_1`, k.need, 1.5)),
      );
      await box.locator("[data-save-csv]").click();
      await box.locator("[data-save-csv]").waitFor({ state: "detached" });
      await dina.locator(`[data-transfer-org="${org.id}"] [data-prepare]`).click();
      await next(dina, "submit").getByRole("button").first().click();
      await next(dina, "wait_authorise").waitFor();
      const batch = await batchRow(w, 3);
      w.row("three months in one transfer", batch, { lines: 3, total: 185 });
      const celia = await adminTransfers(w, "approver");
      await sendBatch(w, celia, batch, `TRF-${run}-4`);

      const page = await w.on("org", PHONE);
      await page.goto(`${w.base}/org`);
      const phone = page.locator(`[data-org-batch="${batch.batch_no}"]`);
      const form = phone.locator("[data-received-form]");
      await form.locator('input[inputmode="decimal"]').fill("170");
      await form.locator('button[type="submit"]').click();
      await phone.locator("[data-received]").waitFor();

      // عاد من نصيب أحدهم ثمانون، ولا يُعرف بعدُ كم كان نصيبه ممّا وصل
      const line = celia.locator("[data-transfer-line]", { hasText: big.name });
      await line.locator('[data-reason-step="return"]').click();
      const give = line.locator('[data-reason-form="return"]');
      await give.locator('input[inputmode="decimal"]').fill("80");
      await give.getByLabel("رقم التحويل في كشف البنك").fill(`RET-${run}-4`);
      await give.locator("input, textarea").last().fill("لم تُوجد الأسرة");
      await give.locator('button[type="submit"]').click();
      await celia.locator('[data-transfer-returns] [data-return="return"]').waitFor();
      let emad = await teamTransfers(w, "confirmer");
      await emad.locator("[data-transfer-turns] button", { hasText: batch.batch_no }).click();
      await withReason(
        emad.locator('[data-transfer-returns] [data-return="return"]'),
        "return-yes",
        "رأيت المبلغ في كشف حسابنا",
      );
      // المبلغ الأقلّ لم يُقبل بعد: لا يُؤكَّد شيء، والدور لمن يقبله.
      await next(emad, "wait_accept").waitFor();

      const calls = async () => {
        const { data } = await dbSays(w, celia, "transfer_turns", {});
        return data.turns.filter((t) => t.batch_no === batch.batch_no).map((t) => t.turn);
      };
      await adminTransfers(w, "approver");
      await openBatch(celia, batch.batch_no);
      await next(celia, "wait_accept").waitFor();
      const early = plain(await said(celia.locator("[data-transfer-batch]")));
      w.check(
        "until the smaller sum is accepted the approver is called to nothing, and reads no missing share",
        (await calls()).length === 0 &&
          (await celia.locator('[data-reason-step="shortfall"]').count()) === 0 &&
          early.includes("عاد 80.00") &&
          !early.includes("وينقصه 20.00"),
        await calls(),
      );
      const jamal = await adminTransfers(w, "adminC");
      await jamal.locator("[data-transfer-turns] button", { hasText: batch.batch_no }).click();
      const accept = next(jamal, "accept");
      await accept.waitFor();
      const facts = plain(await said(accept));
      w.check(
        "an admin who took no part reads what was sent, what arrived and what is missing",
        ["185.00", "170.00", "15.00"].every((x) => facts.includes(x)),
        facts,
      );
      await w.shot(jamal, "19-less-arrived");
      await withReason(accept, "accept", "إشعار البنك يقول 170: أخذ مصرفٌ وسيط رسمه");
      await accept.waitFor({ state: "detached" });

      const shares = await w.sql`
        select o.display_name as child, public.transfer_row_due(d.id)::float as due, d.status
          from public.disbursements d join public.transfer_batch_lines l on l.disbursement_id = d.id
          join public.orphans o on o.id = d.orphan_id where d.batch_id = ${batch.id} order by l.line_no`;

      await page.goto(`${w.base}/org`);
      await phone.waitFor();
      await still(page);
      const rows = {};
      for (const k of [mid, small]) {
        const item = phone.locator("[data-org-row]", { hasText: k.name });
        const hand = item.locator("[data-handover-form]");
        if (!(await hand.isVisible())) await item.locator("[data-row-toggle]").click();
        await hand.waitFor();
        rows[k.name] = plain(await said(item));
        const due = String(shares.find((x) => x.child === k.name).due);
        await hand
          .locator("[data-camera]")
          .setInputFiles(await slipPhoto(page, `${k.name}|${due} USD|${batch.batch_no}`));
        await hand.locator("img").waitFor();
        await hand.locator('input[inputmode="decimal"]').fill(due);
        await hand.locator("[data-save-handover]").click();
        await item.and(phone.locator('[data-state="sent"]')).waitFor();
      }
      w.check(
        "on the phone each child has the share of what arrived, to the cent",
        [mid, small].every((k) =>
          rows[k.name].includes(shares.find((x) => x.child === k.name).due.toFixed(2)),
        ),
        { rows, shares },
      );
      await w.shot(page, "21-organisation-shares-phone", phone);

      emad = await teamTransfers(w, "confirmer");
      await emad.locator("[data-transfer-turns] button", { hasText: batch.batch_no }).click();
      for (const k of [mid, small]) {
        const it = emad.locator('[data-lines="mine"] [data-transfer-line]', { hasText: k.name });
        await it.locator("[data-open-slip]").click();
        await it.locator("[data-confirm]:not([disabled])").click();
        await it.waitFor({ state: "detached" });
      }
      await adminTransfers(w, "approver");
      await celia.locator("[data-transfer-turns] button", { hasText: batch.batch_no }).click();
      await next(celia, "shortfall").waitFor();
      const short = plain(await said(celia.locator("[data-short-line]")));
      w.check(
        "now the share is known: 80.00 came back of 91.89, and 11.89 will not",
        ["80.00", "91.89", "11.89"].every((x) => short.includes(x)) && short.includes(big.name),
        short,
      );
      await w.shot(celia, "20-the-rest-will-not-come-back");
      await withReason(
        celia.locator("[data-short-line]"),
        "shortfall",
        "أخذها البنك رسماً على الإعادة",
      );
      await celia.locator('[data-transfer-returns] [data-return="shortfall"]').waitFor();
      emad = await teamTransfers(w, "confirmer");
      await emad.locator("[data-transfer-turns] button", { hasText: batch.batch_no }).click();
      await next(emad, "decide_shortfall").waitFor();
      await withReason(
        emad.locator('[data-transfer-returns] [data-return="shortfall"]'),
        "return-yes",
        "الرسم ظاهرٌ في إشعار البنك",
      );
      await next(emad, "closed").waitFor();
      const left = await batchRow(w, 3);
      const [sum] = await w.sql`
        select sum(amount) filter (where kind = 'return')::float as back,
               sum(amount) filter (where kind = 'shortfall')::float as lost
          from public.transfer_returns where batch_id = ${batch.id} and state = 'confirmed'`;
      const handed =
        shares.filter((x) => x.child !== big.name).reduce((a, x) => a + x.due * 100, 0) / 100;
      const over = Math.round((170 - handed - sum.back - sum.lost) * 100) / 100;
      const end = plain(await said(emad.locator("[data-transfer-batch]")));
      w.check(
        "every cent that arrived is said: handed, returned, written off, and one cent left from rounding",
        left.closed_at !== null &&
          left.delivered === 2 &&
          over === 0.01 &&
          end.includes("باق من تقريب الأنصبة إلى ما يسلم نقدا") &&
          end.includes("0.01"),
        { handed, ...sum, over, closed: left.closed_at, end },
      );
      await w.shot(emad, "22-closed-to-the-cent");
    },
  },
  {
    name: "6. a protection report, and who can see it",
    async run(w) {
      const mark = `قلقٌ ${w.s.run}`;
      const contact = `witness.${w.s.run}@e2e.invalid`;
      const tabs = [
        "today",
        "decisions",
        "report",
        "transfers",
        "orphans",
        "rec_orgs",
        "contacts",
        "health",
        "golive",
      ];
      const read = async (page, tab) => {
        await page.goto(`${w.base}/admin?tab=${tab}`);
        await page.locator("main h1, main h2").first().waitFor();
        return pageText(page);
      };
      const tickets = async () =>
        w.sql`select t.id, t.priority, c.category, c.restricted from public.cc_tickets t
                join public.cc_conversations c on c.id = t.conversation_id
               where c.category = 'safeguarding' order by t.created_at desc`;
      const before = {
        n: (await tickets()).length,
        contacts: await read(await w.on("approver"), "contacts"),
      };

      // هاتفٌ لم تصله شيفرة الصفحة بعد: النموذج لا يقبل شيئاً يضيع
      const slow = await w.browser.newContext({ viewport: PHONE, javaScriptEnabled: false });
      const early = await slow.newPage();
      await early.goto(`${w.base}/safeguarding`);
      w.check(
        "before the page is alive the report form takes no words that would be lost",
        (await early.locator("#sg-concern").isDisabled()) &&
          (await early.locator('main form button[type="submit"]').isDisabled()),
      );
      await slow.close();
      const page = await w.on("visitor", PHONE);
      await page.goto(`${w.base}/safeguarding`);
      await page.locator("#sg-concern").fill(`${mark}: رأيت ما يقلقني على طفل في الجهة الميدانية.`);
      await page.locator("#sg-child").fill(w.s.children.held.name);
      await page.locator("#sg-contact").fill(contact);
      await page.getByRole("button", { name: "أرسل البلاغ" }).click();
      const answer = page.locator('main [role="status"]');
      await answer.waitFor();
      w.check(
        "the reporter reads where it went and who reads it",
        (await said(answer)).startsWith("وصل بلاغك إلى طابور حماية الطفل، ولا يقرؤه إلا مسؤولوه."),
        await said(answer),
      );
      const after = await tickets();
      w.check("one ticket is stored", after.length === before.n + 1);
      const [{ ref }] = await w.sql`select public.safeguarding_ref(${after[0].id}) as ref`;
      w.check(
        "the reporter leaves with the number the officer sees, and is told who is not informed",
        (await said(answer)).includes(ref) &&
          (await said(answer)).includes("لا تُخبر المنصّة الجهةَ الميدانية بأنّك أبلغت."),
        await said(answer),
      );
      await w.shot(page, "6-report-is-sent");
      w.row("restricted and urgent", after[0], {
        category: "safeguarding",
        restricted: true,
        priority: "urgent",
      });

      const told = await w.sql`
        select distinct n.user_id, o.user_id is not null as officer from public.notifications n
          left join public.cc_safeguarding_officers o on o.user_id = n.user_id and o.revoked_at is null
         where n.title = 'بلاغ حماية ينتظر قراءتك' and n.created_at > now() - interval '1 hour'`;
      w.check(
        "the notice that a report waits is with officers and with nobody else",
        told.length > 0 && told.every((n) => n.officer),
        told,
      );

      const badr = await w.on("adminB");
      // من «اليوم» إلى الطابور بضغطة: لا يفتح صفحةً تقول إنّه فارغ
      await badr.goto(`${w.base}/admin`);
      await badr.locator("[data-safeguarding-door]").click();
      const queue = badr.locator("[data-ticket-queue]");
      await queue.getByText(ref).first().waitFor();
      const mine = queue.locator(`[data-ticket="${after[0].id}"]`);
      await mine.getByRole("button").click();
      const view = queue.locator(`[data-ticket-view="${after[0].id}"]`);
      await view.getByText(mark).waitFor();
      w.check(
        "the officer opens it and reads the concern",
        (await asksDb(w, badr, "cc_ticket_get", { _id: after[0].id })) === "ok",
      );

      const celia = await w.on("approver");
      const texts = {};
      const queueOf = [...tabs];
      const lane = async (page) => {
        for (let tab = queueOf.shift(); tab; tab = queueOf.shift())
          texts[tab] = await read(page, tab);
      };
      const more = await Promise.all([1, 2].map(async () => celia.context().newPage()));
      await Promise.all([celia, ...more].map(lane));
      await Promise.all(more.map((p) => p.close()));
      w.check(
        "an ordinary admin's contact page is the same as before the report",
        texts.contacts === before.contacts,
        differs(before.contacts, texts.contacts),
      );
      const seen = tabs.filter((t) =>
        [mark, contact, after[0].id, ref].some((x) => texts[t].includes(x)),
      );
      w.check(`an ordinary admin finds it on none of her ${tabs.length} pages`, !seen.length, seen);
      w.check(
        "and the server answers her as if it did not exist",
        (await asksDb(w, celia, "cc_ticket_get", { _id: after[0].id })) === "not_found",
      );
      const emad = await teamTransfers(w, "confirmer");
      const team = await pageText(emad);
      w.check(
        "the country supervisor finds nothing on his page",
        !team.includes(mark) && !team.includes(contact),
      );
      w.check(
        "and the server answers him the same",
        (await asksDb(w, emad, "cc_ticket_get", { _id: after[0].id })) === "not_found",
      );
    },
  },
  {
    beside: true,
    name: "7. nothing a donor reads says that a transfer or a report is coming",
    async run(w) {
      const { kids, guest, people, children } = w.s;
      const y = today().slice(0, 4);
      const read = [
        ["sponsor", "/dashboard"],
        ...["renewal", "held", "refund"].map((k) => [
          "sponsor",
          `/sponsorships/${kids[k].sponsorship}`,
        ]),
        ["sponsor", `/sponsorships/${kids.held.sponsorship}/manage`],
        ["sponsor", `/statements/${y}`],
        ["sponsor", `/orphans/${children.renewal.id}`],
        ["sponsor", "/account"],
        ["visitor", "/dashboard"],
        ["visitor", `/sponsorships/${guest.sponsorship}`],
        ["visitor", `/sponsorships/${guest.sponsorship}/manage`],
        ["visitor", `/support/thanks?g=${guest.id}`],
        ["visitor", "/support"],
      ].flatMap(([key, path]) => [
        { key, path, lang: "ar" },
        // ما خلف الدخول بالعربية وحدها (LocaleProvider في _authenticated)
        ...(/^\/(orphans|support)/.test(path) ? [{ key, path, lang: "en" }] : []),
      ]);
      const total = read.length;
      const said = [];
      let lines = 0;
      const lane = async (key) => {
        // متصفّحٌ آخر بجلستها نفسها: لغته لا تغيّر لغة جهازها
        const mine = everywhere(await (await w.on(key, PHONE)).context().storageState(), w.base);
        const { ctx, page } = await device(w.browser, w.base, {
          size: PHONE,
          state: mine,
          who: `${key} reading`,
          trouble: w.trouble,
        });
        for (;;) {
          const i = read.findIndex((r) => r.key === key);
          if (i < 0) break;
          const [{ path, lang }] = read.splice(i, 1);
          await page.goto(`${w.base}${path}${path.includes("?") ? "&" : "?"}lang=${lang}`);
          await page.locator("main").first().waitFor();
          await still(page);
          await page
            .locator("details")
            .evaluateAll((all) => all.forEach((d) => d.setAttribute("open", "")));
          if (await page.locator('[aria-current="step"]', { hasText: "حُوِّل" }).count())
            said.push(`${path}: «حُوِّل» is drawn as the step under way`);
          const text = await page.locator("body").innerText();
          for (const line of plain(text).split("\n")) {
            lines += 1;
            if (promises(line)) said.push(`${path} (${lang}): ${line.trim().slice(0, 160)}`);
          }
        }
        await ctx.close();
      };
      await Promise.all(["sponsor", "sponsor", "visitor", "visitor"].map(lane));
      w.check(
        `none of the ${total} screens she and the guest open says so, in Arabic or English`,
        lines > 500 && said.length === 0,
        { lines, said },
      );
      const sent = await w.sql`
        select title, body from public.notifications
         where user_id in ${w.sql([people.sponsor.id, people.mariama.id])}
            or entity_id = ${guest.id}`;
      const bad = sent.filter((n) => promises(`${n.title}. ${n.body ?? ""}`));
      w.check(
        `none of the ${sent.length} messages written to them says so`,
        sent.length >= 5 && bad.length === 0,
        bad,
      );
    },
  },
];

/** خطوتان لأشخاصٍ مختلفين لا ينتظر أحدهم الآخر تجريان معاً (`beside`: مع التي قبلها). */
const groups = (steps) =>
  steps.reduce((all, s) => {
    if (s.beside) all.at(-1).push(s);
    else all.push([s]);
    return all;
  }, []);

/** ما قالته كلّ خطوةٍ يُطبع مجتمعاً عند تمامها، ولو سقطت. */
async function together(w, steps) {
  const runs = steps.map(async (step) => {
    const t = Date.now();
    const lines = [];
    const view = Object.create(w, { print: { value: (line) => lines.push(line) } });
    try {
      await step.run(view);
    } finally {
      console.log([`\n${step.name}`, ...lines].join("\n"));
      console.log(`  (${Math.round((Date.now() - t) / 1000)}s)`);
    }
  });
  const bad = (await Promise.allSettled(runs)).find((r) => r.status === "rejected");
  if (bad) throw bad.reason;
}

async function main() {
  const { playwright } = requireDeps(["playwright"]);
  startWatchdog("e2e-gift-month", 15);
  const cfg = config();
  const browser = await playwright.chromium.launch();
  const base = baseUrl();
  const w = world({
    cfg,
    browser,
    base,
    pay: process.env.GIFT_MONTH_PAY_URL || base,
    shots: process.env.GIFT_MONTH_SHOTS,
  });
  console.log(w.pay === base ? `on ${base}` : `on ${base}, the fake provider on ${w.pay}`);
  const t0 = Date.now();
  try {
    for (const group of groups(STEPS)) await together(w, group);
  } finally {
    console.log("\nthe whole walk");
    const loud = w.unexpected();
    w.check(
      `no page error, console error, dropped request or 5xx went unnoticed (${w.trouble.length} expected, each with a named reason)`,
      loud.length === 0,
      loud,
    );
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
