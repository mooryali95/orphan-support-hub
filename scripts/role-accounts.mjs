import { createHmac } from "node:crypto";
// حسابات اختبار مزروعة لكلّ دور، للقاعدة المحلية وCI وحدهما، لا للإنتاج أبداً.
// تُعلَّم كلّها admin_test_account في app_metadata وتُسجَّل في admin_test_accounts
// كما يفعل createTestAccount، فيحذفها المشرف من شاشته إن تسرّبت.
//
//   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY=… \
//     node scripts/role-accounts.mjs --seed
//
// e2e-visual وe2e-a11y يقرآن ROLE_ACCOUNTS حين E2E_ROLES=1 فيصوّران شاشات
// الأدوار الحقيقية بعد الدخول، ويتحقّق --verify من عزل الدول بين LK وPK.

export const ROLE_EMAIL_DOMAIN = "e2e.invalid";

/** دورٌ واحد لكلّ حساب، ومسار شاشته الحقيقية. */
export const ROLE_ACCOUNTS = [
  { key: "sponsor", appRole: "sponsor", path: "/dashboard" },
  { key: "admin", appRole: "admin", path: "/admin" },
  { key: "care_org", appRole: "care_org", path: "/org" },
  { key: "guardian", appRole: "guardian", path: "/guardian" },
  { key: "lk_supervisor", appRole: "sponsor", staff: ["LK", "supervisor"], path: "/supervisor" },
  { key: "lk_data_entry", appRole: "sponsor", staff: ["LK", "data_entry"], path: "/country-data" },
  { key: "pk_viewer", appRole: "sponsor", staff: ["PK", "viewer"], path: "/supervisor" },
].map((a) => ({ ...a, email: `role-${a.key.replaceAll("_", "-")}@${ROLE_EMAIL_DOMAIN}` }));

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "host.docker.internal"]);

/** يرفض كلّ هدفٍ غير محلّي، وكلّ تشغيلٍ في بيئة إنتاج. */
export function assertLocalTarget(url, env = {}) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error("SUPABASE_URL غير صالح");
  }
  if (!LOCAL_HOSTS.has(host)) throw new Error(`حسابات الأدوار للقاعدة المحلية وحدها، لا ${host}`);
  if (env.NODE_ENV === "production" || env.VERCEL_ENV === "production")
    throw new Error("حسابات الأدوار ممنوعة في الإنتاج");
  return host;
}

/** كلمة المرور من البيئة، وإلا قيمةٌ محلية ظاهرة لا تصلح إلا للقاعدة المحلية. */
export const rolePassword = (env = {}) => env.E2E_ROLE_PASSWORD || "local-only-Kahatayn-2026";

/** مفتاح جلسة supabase-js في localStorage لعنوانٍ ما. */
export const sessionStorageKey = (url) => `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;

async function rest(base, key, path, init = {}) {
  const res = await fetch(base + path, {
    ...init,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      prefer: "resolution=merge-duplicates,return=minimal",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

/** يدخل بكلمة المرور ويعيد الجلسة كما تحفظها supabase-js. */
export async function signIn(url, anonKey, email, password) {
  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`دخول ${email}: ${res.status}`);
  return res.json();
}

export async function seed(env = process.env) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL وSUPABASE_SERVICE_ROLE_KEY مطلوبان");
  assertLocalTarget(url, env);
  const password = rolePassword(env);
  const list = await rest(url, key, "/auth/v1/admin/users?per_page=1000");
  const existing = new Map((list?.users ?? []).map((u) => [u.email, u.id]));
  const ids = {};
  for (const a of ROLE_ACCOUNTS) {
    let id = existing.get(a.email);
    if (!id) {
      const created = await rest(url, key, "/auth/v1/admin/users", {
        method: "POST",
        body: JSON.stringify({
          email: a.email,
          password,
          email_confirm: true,
          user_metadata: { full_name: `اختبار ${a.key}`, role: a.appRole },
          app_metadata: { admin_test_account: true },
        }),
      });
      id = created?.id;
    }
    if (!id) throw new Error(`تعذّر إنشاء ${a.email}`);
    ids[a.key] = id;
    await rest(url, key, "/rest/v1/user_roles?on_conflict=user_id,role", {
      method: "POST",
      body: JSON.stringify({ user_id: id, role: a.appRole }),
    });
    if (a.staff)
      await rest(url, key, "/rest/v1/country_staff?on_conflict=country_code,user_id", {
        method: "POST",
        body: JSON.stringify({ country_code: a.staff[0], user_id: id, role: a.staff[1] }),
      });
    await rest(url, key, "/rest/v1/admin_test_accounts?on_conflict=user_id", {
      method: "POST",
      body: JSON.stringify({
        user_id: id,
        email: a.email,
        full_name: `اختبار ${a.key}`,
        created_by: ids.admin ?? id,
      }),
    });
    console.log(`  + ${a.key} ${a.email}`);
  }
  return ids;
}

/** الدول التي يُفحص بها العزل: دول فرق الحسابات المزروعة. */
export const ISOLATION_COUNTRIES = [
  ...new Set(ROLE_ACCOUNTS.flatMap((a) => (a.staff ? [a.staff[0]] : []))),
];

/**
 * يحكم على ما رآه حساب فريقٍ قُطري: صفوف country_staff، وجواب country_can لكلّ
 * دولة، وملفات دولٍ أخرى أعادها country_child_file. أيّ ملفٍّ أو صفٍّ أو إذنٍ من
 * دولةٍ غير دولته فشل، وكذلك عجزه عن قراءة دولته.
 */
export function isolationFailures(account, seen) {
  const own = account.staff[0];
  const out = [];
  const leakedRows = (seen.staffRows ?? []).filter((r) => r.country_code !== own);
  if (leakedRows.length)
    out.push(`${account.key} يرى فريق ${leakedRows.map((r) => r.country_code).join(",")}`);
  for (const [country, can] of Object.entries(seen.can ?? {})) {
    if (country !== own && can === true) out.push(`${account.key}: country_can(${country}) صحيح`);
    if (country === own && can !== true) out.push(`${account.key}: لا يقرأ دولته ${own}`);
  }
  const leakedFiles = (seen.files ?? []).filter((f) => f && f.country && f.country !== own);
  if (leakedFiles.length)
    out.push(`${account.key} يرى ملفات ${leakedFiles.map((f) => f.country).join(",")}`);
  return out;
}

/** عزل الدول: فريق LK لا يرى صفوف فريق PK ولا ملفاته عبر country_can، ولا العكس. */
export async function verifyIsolation(env = process.env) {
  const url = env.SUPABASE_URL;
  const anon = env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY;
  const service = env.SUPABASE_SERVICE_ROLE_KEY;
  assertLocalTarget(url, env);
  // ملفات كلّ دولة كما يراها مفتاح الخدمة، لتُطلب من فرق الدول الأخرى.
  const filesByCountry = {};
  if (service)
    for (const c of ISOLATION_COUNTRIES)
      filesByCountry[c] =
        (await rest(url, service, `/rest/v1/orphans?select=id&country_code=eq.${c}&limit=5`)) ?? [];
  const failures = [];
  for (const a of ROLE_ACCOUNTS.filter((x) => x.staff)) {
    const s = await signIn(url, anon, a.email, rolePassword(env));
    const auth = { authorization: `Bearer ${s.access_token}` };
    const call = async (fn, body) => {
      const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: { apikey: anon, "content-type": "application/json", ...auth },
        body: JSON.stringify(body),
      });
      return res.ok ? res.json() : null;
    };
    const seen = {
      staffRows: await rest(url, anon, "/rest/v1/country_staff?select=country_code", {
        headers: auth,
      }),
      can: {},
      files: [],
    };
    for (const c of ISOLATION_COUNTRIES)
      seen.can[c] = await call("country_can", { _country: c, _need: "read" });
    for (const [c, files] of Object.entries(filesByCountry)) {
      if (c === a.staff[0]) continue;
      for (const f of files) {
        const file = await call("country_child_file", { _orphan: f.id });
        if (file && file.id) seen.files.push(file);
      }
    }
    failures.push(...isolationFailures(a, seen));
  }
  return failures;
}

if (process.argv[1]?.endsWith("role-accounts.mjs")) {
  const run = async () => {
    if (process.argv.includes("--seed")) await seed();
    if (process.argv.includes("--verify")) {
      const f = await verifyIsolation();
      if (f.length) throw new Error(`عزل الدول: ${f.join("؛ ")}`);
      console.log("✓ عزل الدول");
    }
  };
  run().catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
}

/** رمز TOTP من سرّ base32 (RFC 6238، ثلاثون ثانية، ستة أرقام). */
export function totp(secret, t = Date.now()) {
  const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret.replace(/=+$/, "").toUpperCase())
    bits += alpha.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = createHmac("sha1", key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}
