import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { providerDeps } from "@/lib/provider-deps.server";
import { resumeCharge } from "@/lib/charge-resume.server";
import { fakeCalls, resetFake } from "@/lib/payments/providers/fake";

/** ضغطة الكافل («حدّث بطاقتك» و«تابع الكفالة») تصل من بدأ عنده الاشتراك، لا مزوّد البيئة. */
const db = vi.hoisted(() => ({ stopped: [] as string[] }));
vi.mock("@/lib/rate-limit", () => ({ hitRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (fn: string) => ({
      data: {
        payment_stopped_providers: db.stopped,
        payment_hold_state: { payments_on_hold: false },
        charge_resume_begin: { ok: true, stop: "t1", provider: "fake", subscription_id: "sub_1" },
        mark_charge_pause_result: "restarted",
      }[fn],
      error: null,
    }),
  },
}));

const deps = () => providerDeps("u1", "billing.resume_failed", "s1");
beforeEach(() => {
  resetFake();
  db.stopped = [];
  // `PAYMENT_PROVIDER` يذكر غيره: المزوّد من سجلّ الاشتراك وحده.
  vi.stubEnv("PAYMENT_PROVIDER", "creem");
  vi.stubEnv("PAYMENTS_ENV", "test");
  vi.stubEnv("PAYMENTS_FAKE", "1");
  vi.stubEnv("PAYMENTS_FAKE_SECRET", "a-test-only-secret-1234");
});
afterEach(() => vi.unstubAllEnvs());

describe("مزوّد الاشتراك القائم", () => {
  it("يُسأل من بدأ عنده الاشتراك", async () => {
    expect((await deps().provider("fake"))?.id).toBe("fake");
    expect(await resumeCharge(deps(), { userId: "u1", sponsorshipId: "s1" })).toEqual({ ok: true });
    expect(fakeCalls).toEqual([{ action: "resume", subscriptionId: "sub_1" }]);
  });

  it("والموقوف إيقافاً طارئاً، أو بلا أسرارٍ هنا، لا يُستبدل بغيره", async () => {
    db.stopped = ["fake"];
    expect(await deps().provider("fake")).toBeNull();
    expect(await resumeCharge(deps(), { userId: "u1", sponsorshipId: "s1" })).toEqual({
      ok: false,
      reason: "try_later",
    });
    db.stopped = [];
    vi.stubEnv("PAYMENTS_ENV", "live");
    expect(await deps().provider("fake")).toBeNull();
    expect(fakeCalls).toEqual([]);
  });
});

/** `paymentProvider()` لبدءٍ جديد وحده: من نادى به اشتراكاً قائماً أوقف خصماً عند غير صاحبه. */
it("لا يُستعمل المزوّد الافتراضي إلا لبدءٍ جديد", () => {
  const files = execSync('grep -rlE "\\bpaymentProvider\\(" src --include=*.ts --include=*.tsx', {
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .filter((f) => !f.endsWith(".test.ts"))
    .sort();
  expect(files).toEqual([
    "src/lib/payments.functions.ts",
    "src/lib/payments/index.ts",
    "src/lib/sponsorships.functions.ts",
  ]);
  const start = readFileSync("src/lib/payments.functions.ts", "utf8");
  expect(start.match(/\bpaymentProvider\(/g)).toHaveLength(1);
  expect(start).toContain("defaultProvider: paymentProvider(stopped).id");
  // خيارات العملة لكفالةٍ لم تبدأ، لا اشتراكٌ قائم.
  const options = readFileSync("src/lib/sponsorships.functions.ts", "utf8");
  expect(options.match(/\bpaymentProvider\(/g)).toHaveLength(1);
  expect(options.slice(0, options.indexOf("paymentProvider()"))).toContain("readPayOptions");
});
