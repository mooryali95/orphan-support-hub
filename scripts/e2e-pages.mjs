// المسارات المشتركة بين e2e-visual وe2e-a11y: مسارات /try ما دام وضع التجربة
// قائماً (يُحذف مع trial.manifest.json فلا تبقى لقطاتٌ لمسارات زالت)، وجلسات
// حسابات الأدوار المزروعة حين E2E_ROLES=1 على قاعدة محلية.
import { existsSync } from "node:fs";
import {
  ROLE_ACCOUNTS,
  assertLocalTarget,
  rolePassword,
  sessionStorageKey,
  signIn,
} from "./role-accounts.mjs";

export const TRIAL_PAGES = [
  "/try",
  "/try/admin",
  "/try/country",
  "/try/supervisor",
  "/try/journey",
];

export const trialPages = (env = process.env) =>
  env.E2E_TRIAL === "0" || !existsSync("trial.manifest.json") ? [] : TRIAL_PAGES;

/**
 * مصفوفة الأدوار الخمسة للّقطات. بمفتاح Supabase محلّي (E2E_ROLES=1) تُصوَّر
 * الشاشات الحقيقية بجلسات مزروعة؛ وبلا مفتاح تُصوَّر نظائرها في /try ما دام وضع
 * التجربة قائماً، فلا تخلو اللقطات من أيّ دور.
 */
export const ROLE_MATRIX = [
  { key: "supporter", real: "sponsor", trial: "/try/account" },
  { key: "country_supervisor", real: "lk_supervisor", trial: "/try/supervisor" },
  { key: "data_entry", real: "lk_data_entry", trial: "/try/country" },
  { key: "viewer", real: "pk_viewer", trial: "/try/office" },
  { key: "admin", real: "admin", trial: "/try/admin" },
];

/** نظائر /try لكلّ دور حين لا مفتاح: [{ key, path }]. */
export function trialRoleVisits(env = process.env) {
  const live = env.E2E_ROLES === "1" && (env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY);
  if (live || trialPages(env).length === 0) return [];
  return ROLE_MATRIX.map((r) => ({ key: `try-${r.key}`, path: r.trial }));
}

/** جلسةٌ لكلّ دور: { key, path, storageKey, session }، أو [] إن لم يُطلب. */
export async function roleSessions(env = process.env) {
  if (env.E2E_ROLES !== "1") return [];
  const url = env.SUPABASE_URL;
  const anon = env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("E2E_ROLES=1 يتطلّب SUPABASE_URL وSUPABASE_PUBLISHABLE_KEY");
  assertLocalTarget(url, env);
  const out = [];
  for (const a of ROLE_ACCOUNTS)
    out.push({
      key: a.key,
      path: a.path,
      storageKey: sessionStorageKey(url),
      session: await signIn(url, anon, a.email, rolePassword(env)),
    });
  return out;
}

/** يزرع الجلسة في localStorage قبل أيّ سكربت للصفحة. */
export const seedSession = (ctx, role) =>
  ctx.addInitScript(
    ([k, v]) => {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* تخزين محجوب */
      }
    },
    [role.storageKey, JSON.stringify(role.session)],
  );

// عنوان الصفحة الواحد: h1 واحدٌ بالضبط (sr-only مقبول) على كل مسار، ومنها /orphans
// و/try/ask و/try/translate/en. يُعيد سطر الخطأ أو null.
export const ONE_H1_PAGES = ["/orphans", "/try/ask", "/try/translate/en"];

export async function checkOneH1(page, where) {
  const n = await page.locator("h1").count();
  return n === 1 ? null : `${where}: expected exactly one h1, found ${n}`;
}
