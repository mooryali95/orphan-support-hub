import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ adminFrom: vi.fn(), schema: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createIsomorphicFn: () => ({ server: () => ({ client: () => async () => "ar" }) }),
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      validator: () => builder,
      handler: (fn: unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.adminFrom },
}));
vi.mock("@/integrations/supabase/types.extra", () => ({
  withDispatch: (client: unknown) => client,
  withPhase4: (client: unknown) => client,
}));
vi.mock("@/lib/schema-preflight.server", () => ({ checkDispatchSchema: mocks.schema }));

import { listMySponsorships } from "./sponsorships.functions";
import { getDispatchHealth } from "./monitoring.functions";

// نتيجة الدالة تُفحص بالشكل لا بالنوع؛ النوع هنا يخدم الاختبار وحده.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
function invoke(fn: unknown, context: unknown): Promise<Loose> {
  return (fn as (args: { context: unknown }) => Promise<Loose>)({ context });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.schema.mockResolvedValue({ ready: true, missing: [] });
});

describe("Sponsorship child-protection regression", () => {
  it("returns the sponsor's active sponsorship without requesting protected columns", async () => {
    const rows = [{ id: "s1", status: "active", orphan: { id: "o1", display_name: "طفل" } }];
    let denied = false;
    const eq = vi.fn().mockImplementation(() => ({
      order: async () => ({
        data: denied ? null : rows,
        error: denied ? { message: "permission denied" } : null,
      }),
    }));
    const select = vi.fn().mockImplementation((columns: string) => {
      denied = /\b(city|photo_url)\b/.test(columns);
      return { eq };
    });
    const result = await invoke(listMySponsorships, {
      userId: "sponsor-1",
      supabase: {
        from: () => ({ select }),
        rpc: async () => ({ data: { sponsorships: [], second: [] }, error: null }),
      },
    });
    expect(result.error).toBeNull();
    expect(result.sponsorships).toEqual(rows);
    expect(eq).toHaveBeenCalledWith("sponsor_id", "sponsor-1");
  });
});

function adminContext(admin: boolean) {
  return {
    supabase: {
      rpc: vi.fn().mockResolvedValue({ data: admin, error: null }),
      from: vi.fn().mockImplementation((table: string) => {
        if (table !== "dispatch_runs") throw new Error("User client cannot count other recipients");
        return {
          select: () => ({
            gte: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }),
          }),
        };
      }),
    },
  };
}

describe("Global notification queue monitoring", () => {
  it("counts pending and failed emails across all recipients, not only the admin", async () => {
    const queue: { user: string; state: string; entity?: string }[] = [
      { user: "admin", state: "pending" },
      { user: "sponsor-1", state: "pending" },
      { user: "sponsor-2", state: "failed" },
      // بريدُ بلاغ حماية: لا يُعدّ، فالعدد وحده يقول إنّ بلاغاً وصل.
      { user: "officer", state: "pending", entity: "safeguarding_report" },
      { user: "reporter", state: "failed", entity: "safeguarding_ticket" },
    ];
    mocks.adminFrom.mockReturnValue({
      select: () => ({
        eq: (_column: string, state: string) => {
          const rows = queue.filter((row) => row.state === state);
          return Object.assign(Promise.resolve({ count: rows.length, error: null }), {
            or: async (filter: string) => {
              expect(filter).toBe("entity.is.null,entity.not.like.safeguarding%");
              const kept = rows.filter((row) => !row.entity?.startsWith("safeguarding"));
              return { count: kept.length, error: null };
            },
          });
        },
      }),
    });
    const result = await invoke(getDispatchHealth, adminContext(true));
    expect(result.allowed).toBe(true);
    expect(result.health.queue).toEqual({ pending: 2, failed: 1 });
    expect(result.health.alerts).toHaveLength(1);
  });

  it("denies non-admin callers before privileged reads", async () => {
    const result = await invoke(getDispatchHealth, adminContext(false));
    expect(result).toEqual({ allowed: false });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
    expect(mocks.schema).not.toHaveBeenCalled();
  });

  it("does not report a failed queue count as a healthy zero", async () => {
    mocks.adminFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          or: async () => ({ count: null, error: { message: "database unavailable" } }),
        }),
      }),
    });
    await expect(invoke(getDispatchHealth, adminContext(true))).rejects.toThrow();
  });
});
