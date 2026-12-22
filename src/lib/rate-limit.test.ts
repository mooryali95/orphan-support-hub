import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
vi.mock("@/integrations/supabase/types.extra", () => ({ withPhase7: (c: unknown) => c }));

import {
  FAIL_CLOSED,
  clientIp,
  guestIdentities,
  hitAll,
  hitRateLimit,
  identityOf,
} from "./rate-limit";

const req = (headers: Record<string, string>) => new Request("https://x.test/", { headers });

describe("APP-10: تحديد المعدّل", () => {
  beforeEach(() => {
    rpc.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("العنوان من cf-connecting-ip وحده: لا x-forwarded-for ولا وكيل المتصفّح", async () => {
    expect(clientIp(req({ "x-forwarded-for": "1.2.3.4" }))).toBe("unknown");
    expect(clientIp(req({ "cf-connecting-ip": "9.9.9.9", "x-forwarded-for": "1.2.3.4" }))).toBe(
      "9.9.9.9",
    );
    const a = await identityOf(req({ "cf-connecting-ip": "9.9.9.9", "user-agent": "A" }));
    const b = await identityOf(req({ "cf-connecting-ip": "9.9.9.9", "user-agent": "B" }));
    expect(a).toBe(b);
    const c = await identityOf(req({ "cf-connecting-ip": "8.8.8.8" }));
    expect(c).not.toBe(a);
  });

  it("المستخدم المسجَّل يُعدّ بمعرّفه", async () => {
    expect(await identityOf(req({}), "u1")).toBe("u:u1");
  });

  it("تعذّر العدّ يُغلق المسارات الحسّاسة ويُبقي البحث مفتوحاً", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "db down" } });
    for (const b of [
      "auth",
      "checkout",
      "api",
      "api_client",
      "cron",
      "intake",
      "portal",
    ] as const) {
      expect(FAIL_CLOSED.has(b)).toBe(true);
      expect((await hitRateLimit(b, "a:x")).allowed).toBe(false);
    }
    expect((await hitRateLimit("search", "a:x")).allowed).toBe(true);
  });

  it("استثناءٌ (مفتاح الخدمة غائب) يُعامَل كتعذّر العدّ لا كانهيار", async () => {
    rpc.mockRejectedValue(new Error("Missing Supabase environment variable(s)"));
    expect((await hitRateLimit("search", "a:x")).allowed).toBe(true);
    expect((await hitRateLimit("auth", "a:x")).allowed).toBe(false);
  });

  it("الحكم من القاعدة يُمرَّر كما هو", async () => {
    rpc.mockResolvedValue({
      data: { allowed: false, hits: 11, limit: 10, reset_at: "2030-01-01T00:00:00Z" },
      error: null,
    });
    expect(await hitRateLimit("auth", "a:x")).toMatchObject({ allowed: false, hits: 11 });
  });

  it("الدفع بلا حساب يُعدّ بالعنوان والجهاز معاً، ومعرّف الجهاز الفاسد يُهمل", async () => {
    const r = req({ "cf-connecting-ip": "9.9.9.9" });
    const ids = await guestIdentities(r, "dev_0123456789abcdef");
    expect(ids).toHaveLength(2);
    expect(ids[0]).toMatch(/^a:[0-9a-f]{32}$/);
    expect(ids[1]).toBe("d:dev_0123456789abcdef");
    expect(await guestIdentities(r, "../x")).toHaveLength(1);
    expect(await guestIdentities(r, null)).toHaveLength(1);
  });

  it("يكفي أن تُرفض هويّةٌ واحدة ليُرفض الطلب، وتُعدّ كلّها", async () => {
    rpc.mockImplementation(async (_fn: string, args: { _identity: string }) => ({
      data: {
        allowed: !args._identity.startsWith("d:"),
        hits: 6,
        limit: 5,
        reset_at: "2030-01-01T00:00:00Z",
      },
      error: null,
    }));
    const v = await hitAll("guest_checkout", ["a:x", "d:y"]);
    expect(v.allowed).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0]![1]).toMatchObject({ _bucket: "guest_checkout", _limit: 5 });
  });

  it("الدفع بلا حساب والمطالبة تُغلق عند تعذّر العدّ", () => {
    for (const b of ["guest_checkout", "claim", "claim_account"] as const) {
      expect(FAIL_CLOSED.has(b)).toBe(true);
    }
  });
});
