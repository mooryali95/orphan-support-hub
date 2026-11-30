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

/** عزل الدول: فريق LK لا يرى صفوف فريق PK ولا العكس. */
export async function verifyIsolation(env = process.env) {
  const url = env.SUPABASE_URL;
  const anon = env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY;
  assertLocalTarget(url, env);
  const failures = [];
  for (const a of ROLE_ACCOUNTS.filter((x) => x.staff)) {
    const s = await signIn(url, anon, a.email, rolePassword(env));
    const rows = await rest(url, anon, "/rest/v1/country_staff?select=country_code", {
      headers: { authorization: `Bearer ${s.access_token}` },
    });
    const leaked = (rows ?? []).filter((r) => r.country_code !== a.staff[0]);
    if (leaked.length) failures.push(`${a.key} يرى ${leaked.map((r) => r.country_code)}`);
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
