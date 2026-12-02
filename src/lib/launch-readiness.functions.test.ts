import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  handler: null as null | ((a: { context: unknown }) => Promise<unknown>),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b = {
      middleware: () => b,
      handler: (fn: (a: { context: unknown }) => Promise<unknown>) => {
        h.handler = fn;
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
