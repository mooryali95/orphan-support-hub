import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * الصلة عند بدء العطاء: تُحفظ بعد إنشائه بدالّتها وحدها، ولا تُرسل حين تكون «عنّي»،
 * وتعذّر حفظها لا يوقف دفعاً ولا تعهّداً أبداً، ولا يُكتب في السجلّ ما هي.
 */
const m = vi.hoisted(() => ({ admin: vi.fn(), user: vi.fn(), checkout: vi.fn(), log: vi.fn() }));

vi.mock("@tanstack/react-start", () => ({
  createIsomorphicFn: () => ({ server: () => ({ client: () => () => "ar" }) }),
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      validator: (parse: (x: unknown) => unknown) => {
        (builder as { parse?: unknown }).parse = parse;
        return builder;
      },
      handler: (fn: (a: { data: unknown }) => unknown) => {
        const parse = (builder as { parse?: (x: unknown) => unknown }).parse;
        return (a: { data: unknown }) => fn({ ...a, data: parse ? parse(a.data) : a.data });
      },
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("https://example.test/"),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/types.extra", () => ({ withM5: (c: unknown) => c }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: m.admin, from: () => ({}) },
}));
vi.mock("@/lib/protection.functions", () => ({ publicClient: () => ({ rpc: vi.fn() }) }));
vi.mock("@/lib/rate-limit", () => ({
  guestIdentities: async () => [],
  hitAll: async () => ({ allowed: true }),
  hitRateLimit: async () => ({ allowed: true }),
  identityOf: async () => "i:hash",
  guestHolder: async () => "hash",
}));
vi.mock("@/lib/payments", () => ({
  CurrencyNotSupportedError: class extends Error {},
  loadStoppedProviders: async () => [],
  providerById: () => ({
    id: "creem",
    supportsRecurring: () => true,
    supportsCurrency: () => true,
    createCheckout: m.checkout,
  }),
}));
vi.mock("@/lib/payment-route-server", () => ({
  routedChoice: async () => ({
    ok: true,
    option: { provider: "creem", method: "card" },
    country: "SA",
    source: "explicit",
    version: 1,
  }),
}));
vi.mock("@/lib/fx-snapshot.server", () => ({
  displaySnapshotFor: async () => ({ ok: true, columns: {} }),
}));
vi.mock("@/lib/server-log", () => ({ logServerError: m.log }));

import { startAccountCheckout, startGuestCheckout } from "./guest-checkout.functions";
import { startGuestChildCheckout } from "./payments.functions";
import { createSponsorship } from "./sponsorships.functions";
import { createPledge } from "./support.functions";

const GUEST = "a9200000-0000-4000-8000-00000000000a";
const ORPHAN = "a9200000-0000-4000-8000-00000000000b";
const PLEDGE = "a9200000-0000-4000-8000-00000000000c";
const SPONSORSHIP = "a9200000-0000-4000-8000-00000000000d";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
const call = (fn: unknown, data: unknown): Promise<Loose> =>
  (fn as (a: unknown) => Promise<Loose>)({ data, context: context() });

const query: Loose = {
  select: () => query,
  eq: () => query,
  maybeSingle: async () => ({
    data: { id: ORPHAN, currency: "EUR", status: "approved" },
    error: null,
  }),
  insert: () => ({
    select: () => ({ single: async () => ({ data: { id: SPONSORSHIP }, error: null }) }),
  }),
};
const context = () => ({ userId: "u1", supabase: { from: () => query, rpc: m.user } });

type Outcome = "saved" | "missing" | "refused" | "throws";
let outcome: Outcome = "saved";
function answer(fn: string) {
  if (fn === "guest_gift_dedication_set" || fn === "set_my_gift_dedication") {
    if (outcome === "throws") throw new Error("network");
    if (outcome === "missing")
      return { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
    if (outcome === "refused") return { data: { ok: false, code: "not_found" }, error: null };
    return { data: { ok: true, relation: "mother" }, error: null };
  }
  if (fn === "payment_hold_state") return { data: { payments_on_hold: false }, error: null };
  if (fn === "create_guest_support" || fn === "create_guest_child_support")
    return { data: GUEST, error: null };
  if (fn === "create_support_pledge") return { data: PLEDGE, error: null };
  return { data: null, error: null };
}

const support = {
  kind: "in_kind",
  targetType: "country",
  target: "LK",
  amount: 50,
  currency: "USD",
  country: "LK",
  provider: "creem",
  method: "card",
};
const child = { orphanId: ORPHAN, amount: 40, currency: "USD", provider: "creem", method: "card" };
const pledge = { kind: "in_kind", targetType: "country", target: "LK", amount: 50 };
const sponsor = { orphanId: ORPHAN, amount: 40, confirmExcess: true };

const saves = (spy: typeof m.admin) =>
  spy.mock.calls.filter(([fn]) => String(fn).endsWith("gift_dedication") || /dedication/.test(fn));

beforeEach(() => {
  outcome = "saved";
  vi.clearAllMocks();
  m.admin.mockImplementation(async (fn: string) => answer(fn));
  m.user.mockImplementation(async (fn: string) => answer(fn));
  m.checkout.mockResolvedValue({ checkoutUrl: "https://pay.test/x", providerCheckoutId: "ch" });
});

describe("the dedication when a gift starts", () => {
  it.each([
    ["guest support", startGuestCheckout, support],
    ["account support", startAccountCheckout, support],
    ["guest monthly child", startGuestChildCheckout, child],
  ])("%s: saved on the guest record before the checkout opens", async (_n, fn, data) => {
    const r = await call(fn, { ...data, dedication: "mother" });
    expect(r).toMatchObject({ ok: true, guestId: GUEST });
    expect(saves(m.admin)).toEqual([
      ["guest_gift_dedication_set", { _guest: GUEST, _relation: "mother" }],
    ]);
    const saved =
      m.admin.mock.invocationCallOrder[
        m.admin.mock.calls.findIndex(([f]) => f === "guest_gift_dedication_set")
      ]!;
    expect(saved).toBeLessThan(m.checkout.mock.invocationCallOrder[0]!);
    // the payment provider never learns it
    expect(JSON.stringify(m.checkout.mock.calls)).not.toMatch(/mother|dedication|والد/);
  });

  it.each([
    ["pledge", createPledge, pledge, "pledge", PLEDGE],
    ["sponsorship", createSponsorship, sponsor, "sponsorship", SPONSORSHIP],
  ])("%s: saved with the giver's own session", async (_n, fn, data, source, id) => {
    const r = await call(fn, { ...data, dedication: "father" });
    expect(r.ok).toBe(true);
    if (source === "pledge") expect(r.dedication).toBe("father");
    expect(saves(m.user)).toEqual([
      ["set_my_gift_dedication", { _source: source, _id: id, _relation: "father" }],
    ]);
  });

  it("«from me» writes nothing anywhere", async () => {
    for (const dedication of [null, undefined]) {
      for (const [fn, data] of [
        [startGuestCheckout, support],
        [startGuestChildCheckout, child],
        [createPledge, pledge],
        [createSponsorship, sponsor],
      ] as const)
        expect((await call(fn, { ...data, dedication })).ok).toBe(true);
    }
    expect([...saves(m.admin), ...saves(m.user)]).toEqual([]);
  });

  it.each(["missing", "refused", "throws"] as const)(
    "a save that is %s never stops the payment or the pledge",
    async (how) => {
      outcome = how;
      for (const [fn, data] of [
        [startGuestCheckout, support],
        [startAccountCheckout, support],
        [startGuestChildCheckout, child],
      ] as const) {
        const r = await call(fn, { ...data, dedication: "dear" });
        expect(r).toMatchObject({ ok: true, checkoutUrl: "https://pay.test/x" });
      }
      expect(await call(createSponsorship, { ...sponsor, dedication: "dear" })).toEqual({
        ok: true,
        sponsorshipId: SPONSORSHIP,
      });
      // and the pledge's receipt is not told what was not saved
      expect(await call(createPledge, { ...pledge, dedication: "dear" })).toMatchObject({
        ok: true,
        dedication: null,
      });
      expect(m.log).toHaveBeenCalledTimes(5);
      expect(JSON.stringify(m.log.mock.calls)).not.toMatch(/dear|mother|father/);
    },
  );

  it("refuses free text where a relation belongs", async () => {
    for (const [fn, data] of [
      [startGuestCheckout, support],
      [startGuestChildCheckout, child],
      [createPledge, pledge],
      [createSponsorship, sponsor],
    ] as const)
      await expect(async () => call(fn, { ...data, dedication: "والدتي فاطمة" })).rejects.toThrow();
    expect(m.admin).not.toHaveBeenCalled();
    expect(m.user).not.toHaveBeenCalled();
  });
});
