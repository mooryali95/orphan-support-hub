import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fakeCalls, resetFake } from "@/lib/payments/providers/fake";
import { Route } from "@/routes/api/payments/reconcile";

/** المسار كما يناديه المجدول: القاعدة وحدها مستبدلة، والمزوّد من السجلّ الحقيقي. */
const db = vi.hoisted(() => ({
  due: {} as Record<string, unknown[]>,
  marks: [] as { fn: string; args: Record<string, unknown> }[],
}));
vi.mock("@/integrations/supabase/cron-auth", () => ({ authenticateCronRequest: () => null }));
vi.mock("@/lib/rate-limit", () => ({
  hitRateLimit: async () => ({ allowed: true }),
  identityOf: async () => "cron",
  tooManyRequests: () => new Response(null, { status: 429 }),
}));
vi.mock("@/lib/ops-jobs.server", () => ({ recordJobRun: async () => {} }));
vi.mock("@/lib/heartbeat.server", () => ({ pingHeartbeat: () => {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      if (fn.startsWith("mark_")) db.marks.push({ fn, args });
      return { data: db.due[fn] ?? null, error: null };
    },
  },
}));

type Handler = (ctx: { request: Request }) => Promise<Response>;
const post = async () => {
  const handlers = (Route.options as { server?: { handlers?: { POST?: Handler } } }).server;
  const res = await handlers!.handlers!.POST!({
    request: new Request("http://localhost/api/payments/reconcile", { method: "POST" }),
  });
  return (await res.json()) as Record<string, { done: number; skipped: number }>;
};

beforeEach(() => {
  resetFake();
  db.marks.length = 0;
  db.due = {
    charge_pauses_due: [
      { stop_id: "t1", provider: "fake", provider_subscription_id: "sub_1", action: "pause" },
    ],
    provider_cancellations_due: [
      {
        sponsorship_id: "s1",
        provider: "fake",
        provider_subscription_id: "sub_2",
        mode: "scheduled",
      },
    ],
    guest_subscription_stops_due: [
      { guest_support_id: "g1", provider: "fake", provider_subscription_id: "sub_3" },
    ],
  };
  // المسار المنشور يختار المزوّد: `PAYMENT_PROVIDER` لا يذكره.
  vi.stubEnv("PAYMENT_PROVIDER", "");
  vi.stubEnv("PAYMENTS_FAKE", "1");
  vi.stubEnv("PAYMENTS_FAKE_SECRET", "a-test-only-secret-1234");
});
afterEach(() => vi.unstubAllEnvs());

describe("المطابقة توقف كلّ اشتراكٍ عند من بدأ عنده", () => {
  it("يُوقف ويُلغى عند مزوّده ولو لم يكن مزوّد البيئة", async () => {
    vi.stubEnv("PAYMENTS_ENV", "test");
    const out = await post();
    expect(fakeCalls).toEqual([
      { action: "pause", subscriptionId: "sub_1" },
      { action: "cancel", subscriptionId: "sub_2" },
      { action: "cancel", subscriptionId: "sub_3" },
    ]);
    expect(out["chargePauses"]).toEqual({ done: 1, failed: 0 });
    for (const k of ["cancellations", "guestStops"])
      expect(out[k]).toEqual({ done: 1, failed: 0, skipped: 0 });
    expect(db.marks.map((m) => m.fn)).toEqual([
      "mark_charge_pause_result",
      "mark_provider_cancel_result",
      "mark_guest_subscription_stop",
    ]);
  });

  it("مزوّدٌ بلا أسرارٍ هنا لا يُنادى: إلغاؤه ينتظر، وإيقافه بندٌ للإدارة من أوّل مرّة", async () => {
    vi.stubEnv("PAYMENTS_ENV", "live");
    const out = await post();
    expect(fakeCalls).toEqual([]);
    expect(db.marks).toEqual([
      {
        fn: "mark_charge_pause_result",
        args: expect.objectContaining({ _stop: "t1", _action: "pause", _result: "unsupported" }),
      },
    ]);
    expect(out["chargePauses"]).toEqual({ done: 0, failed: 1 });
    for (const k of ["cancellations", "guestStops"])
      expect(out[k]).toEqual({ done: 0, failed: 0, skipped: 1 });
  });
});
