import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  handler: null as null | ((a: { context: unknown }) => Promise<unknown>),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b = {
      middleware: () => b,
      validator: () => b,
      handler: (fn: (a: { context: unknown }) => Promise<unknown>) => {
        // getLaunchReadiness أوّل دالّة في الملف.
        h.handler ??= fn;
        return fn;
      },
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const SECRET = "sk_live_should_never_leak_123";

function fakeSupabase(isAdmin: unknown) {
  const read = (data: unknown) => {
    const q: Record<string, unknown> = {
      eq: () => q,
      maybeSingle: () => Promise.resolve({ data, error: null }),
      then: (r: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(r),
    };
    return q;
  };
  const rpc = vi.fn(async (name: string) => {
    if (name === "is_admin") return { data: isAdmin, error: null };
    if (name === "admin_payment_overview")
      return {
        data: {
          providers: [
            { id: "creem", test_only: false, stopped: false, secret_refs: ["CREEM_API_KEY"] },
          ],
          published: { routes: [] },
        },
        error: null,
      };
    if (name === "admin_fx_overview") return { data: { rates: [] }, error: null };
    if (name === "admin_hold_overview")
      return {
        data: {
          payments_on_hold: true,
          email_on_hold: false,
          me: "u1",
          pending: [
            { id: "r1", hold: "payments", reason: "x", requested_by: "u2", requested_at: "" },
          ],
          recent: [],
        },
        error: null,
      };
    return { data: null, error: null };
  });
  const from = vi.fn((t: string) => ({
    select: () =>
      read(
        t === "countries" ? [{ code: "LK" }] : { payments_on_hold: false, email_on_hold: false },
      ),
  }));
  return { rpc, from };
}

describe("getLaunchReadiness", () => {
  beforeEach(async () => {
    vi.stubEnv("CREEM_API_KEY", SECRET);
    await import("./launch-readiness.functions");
  });

  it("refuses a non-admin before reading anything", async () => {
    const sb = fakeSupabase(false);
    expect(await h.handler!({ context: { supabase: sb } })).toEqual({ ok: false });
    expect(sb.rpc).toHaveBeenCalledTimes(1);
    expect(sb.from).not.toHaveBeenCalled();
  });

  it("refuses when the role check errors", async () => {
    const sb = fakeSupabase(true);
    sb.rpc.mockResolvedValueOnce({ data: null, error: { message: "x" } } as never);
    expect(await h.handler!({ context: { supabase: sb } })).toEqual({ ok: false });
    expect(sb.from).not.toHaveBeenCalled();
  });

  it("gives an admin rows that never contain secret values", async () => {
    const sb = fakeSupabase(true);
    const res = (await h.handler!({ context: { supabase: sb } })) as {
      ok: boolean;
      rows: unknown[];
    };
    expect(res.ok).toBe(true);
    expect(res.rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(res)).not.toContain(SECRET);
  });
});

describe("getLaunchReadiness contact center rows", () => {
  it("reads the officer count and comms variables by name, never values", async () => {
    vi.stubEnv("COMMS_INBOUND_WEBHOOK_SECRET", SECRET);
    vi.stubEnv("COMMS_CAPTCHA_SECRET", "");
    await import("./launch-readiness.functions");
    const sb = fakeSupabase(true);
    sb.rpc.mockImplementation((async (name: string) =>
      name === "is_admin"
        ? { data: true, error: null }
        : name === "admin_safeguarding_officer_ready"
          ? { data: { active: 2, named: ["o***@example.org", "d***@example.org"] }, error: null }
          : { data: null, error: { message: "x" } }) as never);
    const res = (await h.handler!({ context: { supabase: sb } })) as {
      rows: { id: string; status: string; items: string[] }[];
    };
    const by = (id: string) => res.rows.find((r) => r.id === id)!;
    expect(by("comms_inbound_secret")).toMatchObject({ status: "ok" });
    expect(by("comms_captcha_secret")).toMatchObject({ status: "missing" });
    expect(by("safeguarding_officer")).toMatchObject({
      status: "ok",
      items: ["o***@example.org", "d***@example.org"],
    });
    expect(JSON.stringify(res)).not.toContain(SECRET);
    vi.unstubAllEnvs();
  });
});

describe("getLaunchReadiness holds", () => {
  it("reads hold state and pending lift requests from admin_hold_overview", async () => {
    vi.stubEnv("CREEM_API_KEY", SECRET);
    await import("./launch-readiness.functions");
    const sb = fakeSupabase(true);
    const res = (await h.handler!({ context: { supabase: sb } })) as {
      rows: { id: string; status: string; items: string[] }[];
    };
    const pay = res.rows.find((r) => r.id === "payment_hold")!;
    const mail = res.rows.find((r) => r.id === "email_hold")!;
    expect(pay).toMatchObject({ status: "missing", items: ["lift_requested"] });
    expect(mail).toMatchObject({ status: "ok", items: [] });
    expect(sb.rpc).toHaveBeenCalledWith("admin_hold_overview", undefined);
  });
});
