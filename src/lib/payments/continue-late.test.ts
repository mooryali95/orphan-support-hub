/**
 * من دفع أوّل شهرٍ بلا حساب ثم ربطه بعد أن أُلغي اشتراكه (`claimed_late_until`): يتابع كفالته من
 * `startCheckout` نفسه باشتراكٍ جديد، بمبلغها وعملتها كما بدأت. وكلّ موقوفةٍ غيرها لا تنتظر دفعاً.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { refuse } from "@/lib/start-refusals";

type Result = { ok: boolean; code?: string; checkoutUrl?: string };
type Handler = (a: { data: unknown; context: unknown }) => Promise<Result>;

const h = vi.hoisted(() => ({
  handlers: [] as unknown[],
  status: "paused",
  until: "2027-02-08T09:00:00Z" as string | null,
  open: true,
  route: "creem",
  asked: [] as string[],
  inserted: [] as Record<string, unknown>[],
  session: null as Record<string, unknown> | null,
}));

vi.mock("@tanstack/react-start", () => ({
  createIsomorphicFn: () => ({ server: () => ({ client: () => async () => "ar" }) }),
  createServerFn: () => {
    const b = {
      middleware: () => b,
      validator: () => b,
      handler: (fn: unknown) => {
        h.handlers.push(fn);
        return fn;
      },
    };
    return b;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("https://example.test/"),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

/** جدولٌ يجيب عن كلّ سلسلةٍ بصفّه. */
const table = (row: unknown, onInsert?: (v: Record<string, unknown>) => void) => {
  const done = { data: row, error: null };
  const q: Record<string, unknown> = {
    single: async () => done,
    maybeSingle: async () => done,
    then: (ok: (v: unknown) => unknown) => Promise.resolve(done).then(ok),
  };
  for (const k of ["select", "eq", "is", "update", "delete"]) q[k] = () => q;
  q["insert"] = (v: Record<string, unknown>) => (onInsert?.(v), q);
  return q;
};
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => table({ id: "p1" }, (v) => h.inserted.push(v)),
    rpc: async (fn: string) => {
      h.asked.push(fn);
      const answers: Record<string, unknown> = {
        claimed_late_until: h.until,
        transfer_support_open: h.open,
        golden_accepts_new_support: false,
        // كفالةٌ بدأت بأقلّ ممّا نُشر بعدها، وبأكثر ممّا بقي لحاجة الطفل
        sponsorship_amount_check: "below",
        request_door: { code: "request_too_big", left: "10.00 USD" },
      };
      return { data: answers[fn] ?? null, error: null };
    },
  },
}));
vi.mock("@/lib/payments", () => ({
  CurrencyNotSupportedError: class extends Error {},
  loadStoppedProviders: async () => new Set(),
  paymentProvider: () => ({ id: h.route }),
  providerById: (id: string) => ({
    id,
    supportsRecurring: () => true,
    createCheckout: async (o: Record<string, unknown>) => {
      h.session = o;
      return { checkoutUrl: "https://pay.test/c", providerCheckoutId: "ch_1" };
    },
  }),
}));
vi.mock("@/lib/payment-route-server", () => ({
  routedChoice: async () => ({
    ok: true,
    option: { provider: h.route, method: "card" },
    country: "SA",
    source: "stored",
    version: 1,
  }),
}));
vi.mock("@/lib/fx-snapshot.server", () => ({
  displaySnapshotFor: async () => ({ ok: true, columns: {} }),
}));
vi.mock("@/lib/rate-limit", () => ({ hitRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/lib/confirmed-email.server", () => ({ confirmedEmailOf: async () => "s@example.test" }));

const mine = () => ({
  id: "11111111-1111-4111-8111-111111111111",
  amount: 46,
  currency: "EUR",
  type: "monthly",
  status: h.status,
  orphan_id: "22222222-2222-4222-8222-222222222222",
  orphans: { display_name: "سلمى", country_code: "LK" },
  charge_currency: "USD",
  charge_amount: 50,
});
await import("@/lib/payments.functions");
const start = (data: Record<string, unknown> = {}) =>
  (h.handlers[1] as Handler)({
    data: { sponsorshipId: mine().id, storedCountry: "SA", ...data },
    context: {
      userId: "u1",
      supabase: {
        from: () => table(mine()),
        rpc: async () => ({ data: { payments_on_hold: false }, error: null }),
      },
    },
  });

beforeEach(() => {
  Object.assign(h, {
    status: "paused",
    until: "2027-02-08T09:00:00Z",
    open: true,
    route: "creem",
    asked: [],
    inserted: [],
    session: null,
  });
});

describe("continuing a sponsorship that was claimed after its subscription was cancelled", () => {
  it("opens a new monthly subscription at the amount and currency it started with", async () => {
    expect(await start()).toMatchObject({ ok: true, checkoutUrl: "https://pay.test/c" });
    expect(h.session).toMatchObject({ amount: 50, currency: "USD", recurring: true });
    expect(h.inserted).toEqual([expect.objectContaining({ amount: 50, status: "pending" })]);
    // مكانُه محفوظٌ له ومبلغُه متّفقٌ عليه من قبل: لا يُسأل عنهما من جديد
    expect(h.asked).not.toContain("request_door");
    expect(h.asked).not.toContain("sponsorship_amount_check");
  });

  it("gives the neutral answer while the child's file takes no money", async () => {
    h.open = false;
    expect(await start()).toEqual({ ok: false, ...refuse("child_under_verification") });
    expect(h.inserted).toEqual([]);
  });

  it("never brings a monthly charge back by a bank transfer", async () => {
    h.route = "manual";
    for (const data of [{ allowManual: true }, { provider: "manual", method: "card" }])
      expect(await start(data)).toMatchObject({ ok: false, unavailable: true });
    expect(h.inserted).toEqual([]);
  });

  it("opens nothing for any other paused or running sponsorship", async () => {
    for (const status of ["paused", "active"]) {
      Object.assign(h, { status, until: status === "paused" ? null : h.until });
      expect(await start(), status).toEqual({ ok: false, ...refuse("sponsorship_not_due") });
    }
    expect(h.inserted).toEqual([]);
  });
});
