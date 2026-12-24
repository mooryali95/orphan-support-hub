import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { publicError } from "@/lib/server-log";

// @ts-expect-error سكربت .mjs بلا أنواع
import { STEPS } from "../../scripts/e2e-gift-month.mjs";
// @ts-expect-error سكربت .mjs بلا أنواع
import { asked, config, EXPECTED, listen } from "../../scripts/gift-month-kit.mjs";

type Allowed = { name: string; is: (t: object) => boolean };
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
      "seed 1a 1b 2a 2b 3a 3b 3c 3d 3e 5a 5b 5c 5d 5e 6 7".split(" "),
    );
  });

  // حقلٌ زاد على ردّ التحويل البنكي ولم تعرفه البروفة أوقفها عنده: الخطوة تملأ كلَّ حقلٍ باسمه
  it("تملأ كلَّ حقلٍ في ردّ التحويل البنكي", () => {
    const fields = read("src/components/admin/decisions/BankRefundDecision.tsx").matchAll(
      /htmlFor="(bank-refund-\w+)"/g,
    );
    const step = read("scripts/e2e-gift-month.mjs");
    const names = [...fields].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(3);
    for (const name of names) expect(step).toContain(`locator("#${name}").fill(`);
  });

  it("لا يمرّ خطأُ صفحةٍ ولا طلبٌ ساقط في صمت، وما يُنتظر مكتوبٌ باسمه", async () => {
    const ctx = new EventEmitter();
    const trouble: { kind: string; text: string }[] = [];
    listen(ctx, "org", trouble);
    const page = { url: () => "http://127.0.0.1/org" };
    const line = (text: string) => ({
      type: () => "error",
      text: () => text,
      location: () => ({ url: "" }),
      page: () => page,
    });
    const dropped = (errorText: string) => ({
      failure: () => ({ errorText }),
      method: () => "GET",
      url: () => "http://127.0.0.1/x",
      frame: () => ({ page: () => page }),
    });
    const reply = (status: number, body = "", path = "x") => ({
      status: () => status,
      text: async () => body,
      request: () => ({ method: () => "POST" }),
      url: () => `http://127.0.0.1/${path}`,
      frame: () => ({ page: () => page }),
    });
    const loud = () => {
      const left = trouble.filter((t) => !EXPECTED.some((x: Allowed) => x.is(t)));
      trouble.length = 0;
      return left.map((t) => t.kind);
    };
    const refused = "Failed to load resource: the server responded with a status of 403 ()";
    ctx.emit("weberror", { error: () => new Error("boom"), page: () => page });
    ctx.emit("console", line(refused));
    ctx.emit("requestfailed", dropped("net::ERR_CONNECTION_REFUSED"));
    ctx.emit("response", reply(503));
    ctx.emit(
      "response",
      reply(200, publicError(new Error("Invalid UUID"), "501194e4118e4b08"), "_serverFn/a"),
    );
    ctx.emit("response", reply(200, `{"ok":true}`, "_serverFn/b"));
    await new Promise((r) => setTimeout(r));
    expect(loud()).toEqual(["page error", "console", "request", "5xx", "server function"]);

    ctx.emit("requestfailed", dropped("net::ERR_ABORTED"));
    ctx.emit("response", reply(404));
    asked.add(page);
    ctx.emit("console", line(refused));
    asked.delete(page);
    expect(loud()).toEqual([]);
    expect(EXPECTED.map((x: Allowed) => x.name)).toHaveLength(4);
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
