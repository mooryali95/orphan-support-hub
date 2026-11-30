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

describe("عزل الدول عبر country_can", () => {
  type Seen = {
    staffRows?: { country_code: string }[];
    can?: Record<string, boolean | null>;
    files?: { country: string }[];
  };
  const isolationFailures = roles.isolationFailures as (a: Account, s: Seen) => string[];
  const lk = ROLE_ACCOUNTS.find((a) => a.staff?.[0] === "LK")!;

  it("يفحص دولتين على الأقلّ ويستدعي country_can وcountry_child_file", () => {
    expect((roles.ISOLATION_COUNTRIES as string[]).length).toBeGreaterThanOrEqual(2);
    const src = readFileSync("scripts/role-accounts.mjs", "utf8");
    expect(src).toContain('call("country_can"');
    expect(src).toContain('call("country_child_file"');
  });

  it("يمرّ حين يرى الفريق دولته وحدها", () => {
    expect(
      isolationFailures(lk, {
        staffRows: [{ country_code: "LK" }],
        can: { LK: true, PK: false },
        files: [{ country: "LK" }],
      }),
    ).toEqual([]);
  });

  it("يفشل إن ظهر ملفّ دولةٍ أخرى أو إذنها أو فريقها", () => {
    expect(isolationFailures(lk, { files: [{ country: "PK" }] })).toHaveLength(1);
    expect(isolationFailures(lk, { can: { LK: true, PK: true } })).toHaveLength(1);
    expect(isolationFailures(lk, { staffRows: [{ country_code: "PK" }] })).toHaveLength(1);
    expect(isolationFailures(lk, { can: { LK: false } })).toHaveLength(1);
  });
});

describe("تحميل أدوات e2e", () => {
  it("يفشل برسالة تركيبٍ واضحة حين تغيب الوحدة، وCI يزرع الأدوار", async () => {
    // @ts-expect-error سكربت .mjs بلا أنواع
    const deps = await import("../../scripts/e2e-deps.mjs");
    expect(() => deps.resolveDep("no-such-e2e-module-xyz", {})).toThrow(/npm install --prefix/);
    expect(deps.searchPaths({ NODE_PATH: "/a", RUNNER_TEMP: "/t" }, "/p")).toEqual([
      "/a",
      "/t/e2e/node_modules",
      "/p/node_modules",
    ]);
    for (const f of ["scripts/e2e-a11y.mjs", "scripts/e2e-visual.mjs"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("requireDeps(");
      expect(src).not.toContain('require.resolve("axe-core/axe.min.js")');
    }
    const ci = readFileSync(".github/workflows/ci.yml", "utf8");
    expect(ci).toContain("node scripts/e2e-deps.mjs playwright axe-core");
    expect(ci).toContain("supabase start");
    expect(ci).toContain('E2E_ROLES: "1"');
    expect(ci).toContain("npm run seed:roles");
  });
});
