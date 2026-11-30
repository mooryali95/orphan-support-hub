import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error سكربت .mjs بلا أنواع
import * as roles from "../../scripts/role-accounts.mjs";
// @ts-expect-error سكربت .mjs بلا أنواع
import { TRIAL_PAGES, trialPages } from "../../scripts/e2e-pages.mjs";

type Account = { appRole: string; staff?: [string, string]; email: string; path: string };
const ROLE_ACCOUNTS = roles.ROLE_ACCOUNTS as Account[];
const { assertLocalTarget, rolePassword, sessionStorageKey } = roles as {
  assertLocalTarget: (url: string, env?: Record<string, string>) => string;
  rolePassword: (env?: Record<string, string>) => string;
  sessionStorageKey: (url: string) => string;
};

describe("حسابات الأدوار المزروعة", () => {
  it("ترفض كلّ قاعدة غير محلية وكلّ بيئة إنتاج", () => {
    expect(() => assertLocalTarget("https://abc.supabase.co")).toThrow();
    expect(() => assertLocalTarget("http://127.0.0.1.evil.com:54321")).toThrow();
    expect(() => assertLocalTarget("not a url")).toThrow();
    expect(() => assertLocalTarget("http://127.0.0.1:54321", { NODE_ENV: "production" })).toThrow();
    expect(assertLocalTarget("http://127.0.0.1:54321")).toBe("127.0.0.1");
    expect(assertLocalTarget("http://localhost:54321")).toBe("localhost");
  });

  it("تغطّي كلّ دور تطبيق وكلّ دور فريق قُطري، مع دولتين لفحص العزل", () => {
    const appRoles = new Set(ROLE_ACCOUNTS.map((a) => a.appRole));
    for (const r of ["admin", "sponsor", "care_org", "guardian"]) expect(appRoles).toContain(r);
    const staff = ROLE_ACCOUNTS.flatMap((a) => (a.staff ? [a.staff] : []));
    expect(new Set(staff.map((s) => s[1]))).toEqual(
      new Set(["supervisor", "data_entry", "viewer"]),
    );
    expect(new Set(staff.map((s) => s[0])).size).toBeGreaterThanOrEqual(2);
  });

  it("بريدٌ غير قابل للتسليم ومفاتيح فريدة ومسارات حقيقية لا تجريبية", () => {
    expect(new Set(ROLE_ACCOUNTS.map((a) => a.email)).size).toBe(ROLE_ACCOUNTS.length);
    for (const a of ROLE_ACCOUNTS) {
      expect(a.email.endsWith("@e2e.invalid")).toBe(true);
      expect(a.path.startsWith("/try")).toBe(false);
    }
  });

  it("تعلّم كلّ حساب حساب اختبار في السجلّ نفسه الذي يحذف منه المشرف", () => {
    const src = readFileSync("scripts/role-accounts.mjs", "utf8");
    expect(src).toContain("admin_test_account: true");
    expect(src).toContain("/rest/v1/admin_test_accounts");
    expect(rolePassword({ E2E_ROLE_PASSWORD: "x" })).toBe("x");
    expect(sessionStorageKey("http://127.0.0.1:54321")).toBe("sb-127-auth-token");
  });
});

describe("اللقطات والوصول", () => {
  it("تشمل الوضع الداكن ومسارات التجربة وشاشات الأدوار", () => {
    const visual = readFileSync("scripts/e2e-visual.mjs", "utf8");
    expect(visual).toMatch(/THEMES = \["light", "dark"\]/);
    for (const s of [visual, readFileSync("scripts/e2e-a11y.mjs", "utf8")]) {
      expect(s).toContain("trialPages()");
      expect(s).toContain("roleSessions()");
    }
    expect(trialPages({})).toEqual(TRIAL_PAGES);
    expect(trialPages({ E2E_TRIAL: "0" })).toEqual([]);
  });
});
