import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// @ts-expect-error سكربت .mjs بلا أنواع
import { STEPS } from "../../scripts/e2e-gift-month.mjs";
// @ts-expect-error سكربت .mjs بلا أنواع
import { config } from "../../scripts/gift-month-kit.mjs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const LOCAL = {
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_PUBLISHABLE_KEY: "k",
  SUPABASE_SERVICE_ROLE_KEY: "k",
  PAYMENTS_FAKE_SECRET: "unit-test-secret-0000",
  LOVABLE_CRON_SECRET: "unit-test-cron-0000",
};

describe("بروفة شهر العطاء على التطبيق الحقيقي", () => {
  it("ترفض كلّ هدفٍ غير محلّي: القاعدة والمصادقة والبريد", () => {
    expect(config(LOCAL).url).toBe(LOCAL.SUPABASE_URL);
    for (const away of [
      { SUPABASE_URL: "https://project.example.test" },
      { DATABASE_URL: "postgresql://postgres:x@db.example.test:5432/postgres" },
      { E2E_MAIL_URL: "https://mail.example.test" },
    ])
      expect(() => config({ ...LOCAL, ...away })).toThrow();
  });

  it("لا تنقص خطوةٌ من المسار", () => {
    expect(STEPS.map((s: { name: string }) => s.name.split(/[. ]/)[0])).toEqual(
      "seed 1a 1b 2a 2b 3a 3b 3c 3d 3e 5a 5b 6 7".split(" "),
    );
  });

  it("تجري في وظيفة الأدوار بعد رحلة الكافل، بالمزوّد التجريبي وحده", () => {
    const ci = read(".github/workflows/ci.yml");
    const at = ci.indexOf("npm run test:e2e:gift-month");
    expect(at).toBeGreaterThan(ci.indexOf("npm run test:e2e:journey"));
    const step = ci.slice(ci.lastIndexOf("- name:", at), at);
    expect(step).toContain('PAYMENTS_FAKE: "1"');
    expect(step).not.toMatch(/CREEM|secrets\./);
    expect(read("package.json")).toContain(
      '"test:e2e:gift-month": "node scripts/e2e-gift-month.mjs"',
    );
  });
});
