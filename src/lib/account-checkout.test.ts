/**
 * بدء الدفع من حساب حين لا يُفتح: كلّ رفضٍ لا يصلحه المتبرّع بتغيير اختياره يعود
 * `unavailable` فتعرض الورقة تعهّده، وما يصلحه يبقى رسالةً مع زرّ الدفع، والضيف كما كان.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { ok: boolean; error?: string; unavailable?: true };
type Handler = (a: { data: unknown; context: unknown }) => Promise<Result>;

const h = vi.hoisted(() => ({
  handlers: [] as unknown[],
  createError: null as string | null,
  held: false,
  supports: true,
  checkout: null as unknown,
  rpc: [] as [string, Record<string, unknown> | undefined][],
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
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (fn: string, args?: Record<string, unknown>) => {
      h.rpc.push([fn, args]);
      if (fn === "payment_hold_state") return { data: { payments_on_hold: h.held }, error: null };
      if (fn === "create_guest_support")
        return h.createError
          ? { data: null, error: { message: h.createError } }
          : { data: "11111111-0000-4000-8000-000000000001", error: null };
      return { data: null, error: null };
    },
  },
}));
vi.mock("@/lib/payments", () => {
  class CurrencyNotSupportedError extends Error {}
  return {
    CurrencyNotSupportedError,
    loadStoppedProviders: async () => new Set(),
    providerById: () => ({
      id: "creem",
      supportsCurrency: () => h.supports,
      createCheckout: async () => {
        if (h.checkout === "currency") throw new CurrencyNotSupportedError();
        if (h.checkout) throw h.checkout;
        return { checkoutUrl: "https://pay.test/c", providerCheckoutId: "ch_1" };
      },
    }),
  };
});
vi.mock("@/lib/payment-route-server", () => ({
  routedChoice: async () => ({
    ok: true,
    option: { provider: "creem", method: "card" },
    country: "TR",
    source: "explicit",
    version: 1,
  }),
}));
vi.mock("@/lib/fx-snapshot.server", () => ({
  displaySnapshotFor: async () => ({ ok: true, columns: {} }),
}));
vi.mock("@/lib/rate-limit", () => ({
  hitRateLimit: async () => ({ allowed: true }),
  hitAll: async () => ({ allowed: true }),
  guestIdentities: async () => [],
  identityOf: async () => "i:hash",
}));
vi.mock("@/lib/server-log", () => ({ logServerError: vi.fn() }));

const data = {
  kind: "in_kind",
  targetType: "country",
  target: "LK",
  amount: 50,
  currency: "EUR",
  country: "LK",
  provider: "creem",
  method: "card",
  payerCountry: "TR",
};

/** الدالّتان أوّل ما يُعرَّف في الملف: الضيف ثم صاحب الحساب. */
const [guest, account] = (await import("./guest-checkout.functions").then(() => [
  (d = data) => (h.handlers[0] as Handler)({ data: d, context: {} }),
  (d = data) => (h.handlers[1] as Handler)({ data: d, context: { userId: "u1" } }),
])) as [(d?: typeof data) => Promise<Result>, (d?: typeof data) => Promise<Result>];

beforeEach(() => {
  Object.assign(h, { createError: null, held: false, supports: true, checkout: null, rpc: [] });
});

describe("account checkout refusals", () => {
  it("starts for both, and names the account only for the donor", async () => {
    expect((await guest()).ok).toBe(true);
    expect((await account()).ok).toBe(true);
    const calls = h.rpc.filter(([fn]) => fn === "create_guest_support").map(([, args]) => args!);
    expect(calls[0]).not.toHaveProperty("_account");
    expect(calls[1]).toMatchObject({ _account: "u1", _ip_hash: null });
  });

  it.each([
    [
      "a database without the account checkout yet",
      () => {
        h.createError =
          "Could not find the function public.create_guest_support(_account, _amount) in the schema cache";
      },
    ],
    [
      "an undefined function",
      () => (h.createError = "function create_guest_support does not exist"),
    ],
    ["a country not open for collection", () => (h.createError = "country_not_active")],
    ["a provider that breaks", () => (h.checkout = new Error("502"))],
    ["a provider that refuses the currency", () => (h.checkout = "currency")],
    ["an adapter without the currency", () => (h.supports = false)],
  ])("%s opens the pledge for the donor, and leaves the guest as before", async (_, arrange) => {
    arrange();
    const donor = await account();
    expect(donor).toMatchObject({ ok: false, unavailable: true });
    expect(donor.error).toBeTruthy();
    const visitor = await guest();
    expect(visitor.ok).toBe(false);
    expect(visitor).not.toHaveProperty("unavailable");
  });

  it("says why for a country not open yet, and offers the pledge by name", async () => {
    h.createError = "country_not_active";
    expect((await account()).error).toContain("تعهّداً");
    expect((await guest()).error).not.toContain("تعهّداً");
  });

  it("a hold opens the pledge, as before", async () => {
    h.held = true;
    expect(await account()).toMatchObject({ ok: false, unavailable: true });
    expect(await guest()).toMatchObject({ ok: false, unavailable: true });
  });

  it.each(["currency_not_payable", "target_not_found"])(
    "%s is the donor's to change: a message, and the pay button stays",
    async (code) => {
      h.createError = code;
      const donor = await account();
      expect(donor.ok).toBe(false);
      expect(donor).not.toHaveProperty("unavailable");
    },
  );
});
