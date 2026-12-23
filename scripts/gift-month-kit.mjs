// عُدّة بروفة «عطاؤك حتى يصل» (scripts/e2e-gift-month.mjs): الأشخاص، والزرع، والدخول الحقيقيّ
// برمز البريد ثم رمز التطبيق، وقراءة القاعدة. للقاعدة المحلية وحدها.
//
// Kit of the gift month rehearsal: the people, the seeded facts, the real sign in (emailed code,
// then the authenticator code) and the database reads. Local database only.
import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";

import { assertLocalTarget, rolePassword, totp } from "./role-accounts.mjs";
import { withTimeouts } from "./e2e-guard.mjs";

export const COUNTRY = "SN";
export const OTHER_COUNTRY = "PK";
const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const LOCAL_MAIL = "http://127.0.0.1:54324";

/**
 * أسماءٌ خيالية: شاشات التحويل تسمّي الأشخاص بأسمائهم ومعها البريد مقنّعاً. `run` حسابٌ جديد لكلّ
 * تشغيل، لأن شاشته لا تخلو ممّا تركه التشغيل السابق. و`adminC` مديرٌ لا يشارك في تحويل، فيقبل ما
 * وصل على غير سعره.
 */
export const PEOPLE = {
  adminA: { at: "amal.gift", name: "أمل صالح", role: "admin" },
  adminB: { at: "badr.gift", name: "بدر النجار", role: "admin" },
  approver: { at: "celia.gift", name: "سيلينا عمر", role: "admin" },
  adminC: { at: "jamal.gift", name: "جمال عيسى", role: "admin" },
  preparer: { at: "dina.gift", name: "دينا فارس", role: "sponsor", staff: [COUNTRY, "data_entry"] },
  confirmer: {
    at: "emad.gift",
    name: "عماد ديوب",
    role: "sponsor",
    staff: [COUNTRY, "supervisor"],
  },
  otherTeam: {
    at: "hani.gift",
    name: "هاني إقبال",
    role: "sponsor",
    staff: [OTHER_COUNTRY, "supervisor"],
  },
  stranger: { at: "iman.gift", name: "إيمان ساو", role: "sponsor" },
  org: { at: "fatou", name: "فاتو ديالو", role: "care_org", run: true },
  oldOrg: { at: "kadi", name: "كادي فال", role: "care_org", run: true },
  sponsor: { at: "ghada", name: "غادة سالم", role: "sponsor", run: true },
};

export const PHONE = { width: 390, height: 844 };
export const DESK = { width: 1280, height: 900 };

/** ما كُتب في القاعدة مباشرةً أو أُرسل حدثاً موقَّعاً، بسببه: يُطبع في آخر البروفة. */
export function ledger() {
  const facts = [];
  return {
    facts,
    note(what, why) {
      if (!facts.some((f) => f.what === what)) facts.push({ what, why });
    },
  };
}

export function config(env = process.env) {
  const need = (k) => {
    if (!env[k]) throw new Error(`e2e-gift-month: ${k} is required`);
    return env[k];
  };
  const url = need("SUPABASE_URL");
  const db = env.DATABASE_URL || LOCAL_DB;
  const mail = env.E2E_MAIL_URL || LOCAL_MAIL;
  for (const target of [url, db, mail]) assertLocalTarget(target, env);
  return {
    url,
    db,
    mail,
    anon: need("SUPABASE_PUBLISHABLE_KEY"),
    service: need("SUPABASE_SERVICE_ROLE_KEY"),
    fakeSecret: need("PAYMENTS_FAKE_SECRET"),
    cronSecret: need("LOVABLE_CRON_SECRET"),
    password: rolePassword(env),
  };
}

export const openDb = (cfg) => postgres(cfg.db, { max: 2, onnotice: () => {} });

const authHeaders = (cfg) => ({
  apikey: cfg.service,
  authorization: `Bearer ${cfg.service}`,
  "content-type": "application/json",
});

async function adminCall(cfg, method, path, body) {
  const res = await fetch(`${cfg.url}/auth/v1/admin${path}`, {
    method,
    headers: authHeaders(cfg),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`auth admin ${path}: ${res.status} ${text.slice(0, 160)}`);
  return text ? JSON.parse(text) : null;
}

/** حسابٌ حقيقيّ بدوره، وعوامله القديمة محذوفة فيسجّل عامله أمام الشاشة من جديد. */
async function seedPerson(cfg, sql, key, run) {
  const p = PEOPLE[key];
  const email = `${p.at}${p.run ? `.${run}` : ""}@e2e.invalid`;
  let [user] = await sql`select id from auth.users where email = ${email}`;
  if (!user)
    user = await adminCall(cfg, "POST", "/users", {
      email,
      password: cfg.password,
      email_confirm: true,
      user_metadata: { full_name: p.name, role: p.role },
      app_metadata: { admin_test_account: true },
    });
  const id = user.id;
  await sql`delete from auth.mfa_factors where user_id = ${id}`;
  await sql`insert into public.user_roles (user_id, role) values (${id}, ${p.role}) on conflict do nothing`;
  if (p.staff)
    await sql`insert into public.country_staff (country_code, user_id, role)
              values (${p.staff[0]}, ${id}, ${p.staff[1]}) on conflict do nothing`;
  await sql`insert into public.admin_test_accounts (user_id, email, full_name, created_by)
            values (${id}, ${email}, ${p.name}, ${id}) on conflict do nothing`;
  return { key, id, email };
}

/** أطفال البروفة: ضيفٌ عن والدته، وكفالةٌ يتعثّر تجديدها، وطفلٌ يُحجز، وشهرٌ يُردّ بعد التحويل. */
export const CHILDREN = [
  { key: "mother", name: "أمينة", need: 50 },
  { key: "renewal", name: "عثمان", need: 60 },
  { key: "held", name: "خديجة", need: 45 },
  { key: "refund", name: "إبراهيم", need: 35 },
];

/** ما لا شاشة له في هذا المسار، أو له شاشةٌ خارجه: يُكتب في القاعدة المحلية ويُسجَّل سببه. */
export async function seedMonth(cfg, sql, note) {
  const run = Date.now().toString(36);
  const people = {};
  for (const key of Object.keys(PEOPLE)) people[key] = await seedPerson(cfg, sql, key, run);
  note(
    "auth.users, user_roles, country_staff, admin_test_accounts: eleven people with their roles",
    "accounts and roles come from the admin screens outside this path",
  );
  note(
    "auth.mfa_factors: the second factors of the same people from an earlier run are deleted",
    "each person enrols a new one on the screen in every run",
  );
  await sql`update public.cc_safeguarding_officers set revoked_at = now()
             where user_id = ${people.adminB.id} and revoked_at is null`;
  note(
    "cc_safeguarding_officers: the officer named by an earlier run is revoked",
    "so that admin A names her on the screen again",
  );
  await sql`update public.platform_settings set payments_on_hold = false, payments_hold_reason = null where id`;
  note(
    "platform_settings.payments_on_hold = false",
    "the hold is lifted by two admins on the go live screen, outside this path",
  );
  await sql`update public.transfer_exclusions e
               set lifted_by = ${people.adminB.id}, lifted_at = now(), lift_reason = 'بروفةٌ سابقة انتهت'
              from public.orphans o
             where o.id = e.orphan_id and o.code like 'GM-%' and e.lifted_at is null`;
  note(
    "transfer_exclusions: holds left by an earlier rehearsal that stopped half way are lifted",
    "only children this script made (code GM-); this run's own hold is placed and lifted on the screen",
  );
  await sql`update public.countries set status = 'active' where live_focus`;
  await sql`insert into public.payment_routes (set_id, scope, priority, provider_id, method_code, label_ar,
              label_en, currency, recurring, enabled, env)
            select id, 'DEFAULT', 40, 'fake', 'card', 'بطاقة (تجريبي)', 'Card (sandbox)', 'USD', true, true, 'test'
              from public.payment_route_sets where status = 'published' limit 1
            on conflict (set_id, scope, priority) do nothing`;
  await sql`update public.payment_providers set stopped = false where id = 'fake'`;
  note(
    "payment_routes, payment_providers, countries: one test route for the fake provider, not stopped, in the five countries",
    "the routing screen publishes live routes; the fake provider is test only by design",
  );

  const org = { id: randomUUID(), name: `دار الرجاء ${run}` };
  await seedOrg(sql, org, people.org.id);
  const children = {};
  for (const [i, c] of CHILDREN.entries())
    children[c.key] = await seedChild(sql, org.id, `GM-${run}-${i + 1}`, c, i);
  note(
    "care_organizations, orphans, orphan_documents: one approved organisation and four approved children",
    "registration and approval have their own screens and tests, outside this path",
  );
  return { run, people, org, children };
}

const seedOrg = (sql, org, owner) =>
  sql`insert into public.care_organizations (id, name, status, country_code, owner_id)
      values (${org.id}, ${org.name}, 'approved', ${COUNTRY}, ${owner})`;

/** طفلٌ معتمد بوثيقتيه، بكود هذا التشغيل. */
async function seedChild(sql, org, at, c, i) {
  const id = randomUUID();
  const code = at.toUpperCase();
  await sql`insert into public.orphans (id, code, display_name, gender, monthly_need, funded_monthly, currency,
              status, country, org_id)
            values (${id}, ${code}, ${c.name}, ${i % 2 ? "male" : "female"}, ${c.need}, 0, 'USD',
              'under_review', ${COUNTRY}, ${org})`;
  for (const kind of ["death_certificate", "guardianship_proof"])
    await sql`insert into public.orphan_documents (orphan_id, kind, doc_type, storage_path, file_name, verified, verified_at)
              values (${id}, ${kind}, ${kind}, ${`${id}/${kind}.pdf`}, ${`${kind}.pdf`}, true, now())`;
  await sql`update public.orphans set status = 'approved', approved_at = now() - interval '90 days' where id = ${id}`;
  return { id, name: c.name, need: c.need, code };
}

/** جهةٌ لم يُفتح تحويلها، وطفلٌ عندها كفله صاحبه بتحويلٍ بنكي بعملته، ولم يصل مبلغه بعد. */
export async function seedOldHome(sql, s, note, { child, charge, currency, since }) {
  const org = { id: randomUUID(), name: `دار السلام ${s.run}` };
  await seedOrg(sql, org, s.people.oldOrg.id);
  const kid = await seedChild(sql, org.id, `GM-${s.run}-5`, child, 0);
  const sponsorship = randomUUID();
  await sql`insert into public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider, created_at,
              charge_amount, charge_currency, fx_pair, fx_rate, fx_as_of, fx_source)
            values (${sponsorship}, ${s.people.sponsor.id}, ${kid.id}, ${kid.need}, 'USD', 'pending_payment', 'manual',
              ${`${since}T06:00:00Z`}, ${charge}, ${currency}, ${`${currency}/USD`}, ${kid.need / charge}, ${since},
              'نشرة البنك المركزي')`;
  note(
    "care_organizations, orphans, sponsorships: a second organisation, and one sponsorship by bank transfer that waits for its money since the month before last",
    "the money must be older than the month the first organisation's transfers start, and nobody can wait two months",
  );
  return { org, kid, sponsorship };
}

/** أطفالٌ عند الجهة نفسها، وكفالاتهم على صفحة الدفع: بدؤها على الشاشة هو الخطوة 2b. */
export async function seedAtCheckout(sql, s, note, children) {
  const kids = [];
  for (const [i, c] of children.entries()) {
    const kid = await seedChild(sql, s.org.id, `GM-${s.run}-${6 + i}`, c, i + 1);
    const sponsorship = randomUUID();
    await sql`insert into public.sponsorships (id, sponsor_id, orphan_id, amount, currency, status, provider)
              values (${sponsorship}, ${s.people.sponsor.id}, ${kid.id}, ${kid.need}, 'USD', 'pending_payment', 'fake')`;
    kids.push({ ...kid, sponsorship });
  }
  note(
    `orphans, sponsorships: ${children.length} more children, each with a sponsorship already at the payment page`,
    "step 2b starts three on the screen; the money itself comes through the signed webhook",
  );
  return kids;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** آخر رمزٍ من ستّة أرقام وصل هذا البريد بعد لحظةٍ ما، من صندوق البريد المحلي. */
export async function mailCode(cfg, email, since) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(
      `${cfg.mail}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    ).catch(() => null);
    if (!res) break;
    const { messages = [] } = await res.json();
    const hit = messages.find((m) => Date.parse(m.Created) >= since - 1500);
    if (hit) {
      const full = await (await fetch(`${cfg.mail}/api/v1/message/${hit.ID}`)).json();
      const code = /\b(\d{6})\b/.exec(full.Text ?? "")?.[1];
      if (code) return code;
    }
    await sleep(250);
  }
  // عدّاءٌ بلا صندوق بريد: الرمز نفسه يصدره خادم المصادقة بمفتاح الخدمة المحلي.
  const link = await adminCall(cfg, "POST", "/generate_link", { type: "magiclink", email });
  if (!link?.email_otp) throw new Error(`no sign in code for ${email}`);
  return link.email_otp;
}

/**
 * ما يُنتظر من ضجيجٍ في الطريق، كلٌّ باسمه وسببه. وما سواه، خطأُ صفحةٍ أو سطرُ خطأٍ أو طلبٌ سقط أو ردٌّ
 * 5xx، يُسقط البروفة ولو نجحت كلّ خطوةٍ فيها.
 */
export const EXPECTED = [
  {
    name: "a page that moved on drops the requests it no longer needs",
    is: (t) => t.kind === "request" && /ERR_ABORTED/.test(t.text),
  },
  {
    name: "the database refuses a call made on purpose by someone who must not make it",
    is: (t) => t.asked && /\b(400|401|403|404)\b/.test(t.text),
  },
  {
    name: "not_found raised by the database (P0002) reaches the browser as 500 from its API; the call was made on purpose and its check reads the code",
    is: (t) => t.asked && /\b500\b.*127\.0\.0\.1:\d+\/rest\/v1\/rpc\/cc_ticket_get$/.test(t.text),
  },
  {
    name: "the local sign in service has no passkeys, and the account page asks it for them",
    is: (t) => t.at === "/account" && /\b404\b.*127\.0\.0\.1:\d+\/auth\/v1\/passkeys$/.test(t.text),
  },
];

/** ما تكتبه كلّ دالّة خادمٍ رمت خطأً، أيّاً كان نوعه (`publicError` في `src/lib/server-log.ts`). */
export const SERVER_FN_FAILED = /\(المرجع: [0-9a-f]{8,}\)/;
/** صفحة الطلب؛ وطلبٌ سبق صفحته لا صفحة له بعد. */
function pageOf(r) {
  try {
    return r.frame().page();
  } catch {
    return null;
  }
}
/** يكتب كلّ ما ساء في جهاز شخصٍ حتى يُسأل عنه آخر الطريق. */
export function listen(ctx, who, trouble) {
  const add = (kind, text, page) =>
    trouble.push({
      who,
      kind,
      text: String(text).replace(/\s+/g, " ").slice(0, 300),
      at: page ? new URL(page.url(), "http://x").pathname : "",
      asked: Boolean(page && asked.has(page)),
    });
  ctx.on("weberror", (e) => add("page error", e.error()?.stack ?? e.error(), e.page()));
  ctx.on("console", (m) => {
    if (m.type() === "error") add("console", `${m.text()} ${m.location().url}`, m.page());
  });
  ctx.on("requestfailed", (r) => {
    add("request", `${r.failure()?.errorText} ${r.method()} ${r.url()}`, pageOf(r));
  });
  ctx.on("response", (r) => {
    const page = pageOf(r);
    if (r.status() >= 500) add("5xx", `${r.status()} ${r.request().method()} ${r.url()}`, page);
    // دالّة خادمٍ سقطت تردّ 200 والخطأ في جوابها، فلا يراه من ينظر إلى الحالة وحدها
    if (new URL(r.url()).pathname.startsWith("/_serverFn/"))
      void r
        .text()
        .then((body) => SERVER_FN_FAILED.test(body) && add("server function", r.url(), page))
        .catch(() => {});
  });
}
/** صفحاتٌ تُنادى منها الآن دالّةٌ يجب أن تُرفض. */
export const asked = new Set();

/** صفحةٌ بسياقٍ مستقلّ: جهاز شخصٍ واحد، بعنوانه كما تكتبه الحافة. */
export async function device(browser, base, { size, address, state, who, trouble } = {}) {
  const ctx = await browser.newContext({
    viewport: size ?? DESK,
    locale: "ar",
    isMobile: size === PHONE,
    hasTouch: size === PHONE,
    reducedMotion: "reduce",
    ...(state ? { storageState: state } : {}),
    ...(address ? { extraHTTPHeaders: { "cf-connecting-ip": address } } : {}),
  });
  await ctx.addCookies([
    { name: "kh_lang", value: "ar", domain: new URL(base).hostname, path: "/" },
  ]);
  const page = withTimeouts(await ctx.newPage());
  if (trouble) listen(ctx, who, trouble);
  return { ctx, page };
}

/** الصفحة هدأت: لا طلب معلّق (أو مضت ثوانٍ لأنّ شيئاً يُسأل دوريّاً)، ونصّها لم يعد يتغيّر. */
export async function still(page) {
  await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
  await page.evaluate(async () => {
    const text = () => (document.querySelector("main") ?? document.body).textContent;
    let last = text();
    let same = 0;
    for (let i = 0; i < 40 && same < 4; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const now = text();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  });
}

/** الدخول كما يفعله صاحبه: بريده، ثم الرمز الذي وصله. */
export async function signInByMail(cfg, base, page, email, redirect) {
  await page.goto(`${base}/auth?redirect=${encodeURIComponent(redirect)}`);
  const box = page.locator('input[type="email"]').first();
  await box.waitFor();
  const since = Date.now();
  await box.fill(email);
  await page.locator('form button[type="submit"]').first().click();
  const otp = page.locator('input[autocomplete="one-time-code"]').first();
  await otp.waitFor();
  await otp.pressSequentially(await mailCode(cfg, email, since));
  await page.waitForURL((u) => u.pathname !== "/auth");
}

/** العامل الثاني كما تطلبه الشاشة: المفتاح المعروض يُدخل في «التطبيق»، ثم رمزه. */
export async function enrolSecondFactor(page, { start, input }) {
  if (start) await page.getByRole("button", { name: start }).click();
  const secret = (await page.locator("p.select-all").first().innerText()).trim();
  await page.locator(input).fill(totp(secret));
  await page.locator(input).press("Enter");
  return secret;
}

/** يدخل رمز التطبيق في جلسةٍ جديدة لصاحب العامل نفسه. */
export async function answerSecondFactor(page, input, secret) {
  await page.locator(input).fill(totp(secret));
  await page.locator(input).press("Enter");
}

/** حدثٌ موقَّع من المزوّد التجريبي إلى مسار الـwebhook الحقيقي. */
export async function providerEvent(cfg, base, event) {
  const raw = JSON.stringify({ occurred_at: new Date().toISOString(), ...event });
  const res = await fetch(`${base}/api/payments/webhook/fake/test`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-fake-signature": createHmac("sha256", cfg.fakeSecret).update(raw).digest("hex"),
    },
    body: raw,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`webhook ${event.kind}: ${res.status} ${text.slice(0, 200)}`);
  return text;
}

/** المجدول كما يناديه المضيف كلّ ساعة. */
export async function reconcile(cfg, base) {
  const res = await fetch(`${base}/api/payments/reconcile`, {
    method: "POST",
    headers: { authorization: `Bearer ${cfg.cronSecret}` },
  });
  const body = await res.json();
  if (!res.ok || !body.ok) throw new Error(`reconcile: ${res.status} ${JSON.stringify(body)}`);
  return body;
}
