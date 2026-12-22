/**
 * «حدّث بطاقتك» في الخادم: كلّ رفضٍ بترتيبه، والرابط على نطاق المزوّد وحده، ولا رقم عميلٍ
 * ولا رابط في سجلٍّ ولا أثر.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { openCardPage, type CardPageDeps } from "./card-page.server";
import { creemProvider } from "./payments/creem";
import { manualProvider } from "./payments/manual";
import type { PaymentProvider } from "./payments/types";

const WHO = { userId: "u1", sponsorshipId: "11111111-0000-4000-8000-000000000001" };
const LINK = "https://creem.io/my-orders/login/s3cret";
const REF = { provider: "creem", payer: "self", customer_id: "cust_1", subscription_id: "sub_1" };
const UNKNOWN = { ...REF, payer: "unknown", customer_id: null };
const OTHER = { ...REF, payer: "other", customer_id: null };

type Over = {
  allowed?: boolean;
  ref?: unknown;
  /** ما تجيبه القاعدة بعد أن يُسأل المزوّد عن العميل */
  refAfter?: unknown;
  saveError?: string;
  refError?: string;
  hold?: unknown;
  holdError?: string;
  auditError?: string;
  provider?: PaymentProvider | null;
};

/** ما طُلب من القاعدة والمزوّد بترتيبه، وما سُجّل من الأخطاء */
let calls: string[] = [];
let args: Record<string, Record<string, unknown> | undefined> = {};
let errors: string[] = [];

function provider(over: Partial<PaymentProvider> = {}): PaymentProvider {
  return {
    ...manualProvider,
    id: "creem",
    billingPortalLink: async () => (calls.push("link"), { url: LINK }),
    subscriptionSnapshot: async () => (
      calls.push("snapshot"),
      {
        status: "active",
        customerId: "cust_2",
        customerEmail: "payer@example.test",
        nextChargeAt: "2027-01-10T00:00:00Z",
      }
    ),
    ...over,
  } as PaymentProvider;
}

function deps(over: Over = {}): CardPageDeps {
  const err = (message?: string) => (message ? { message } : null);
  return {
    allowed: async () => over.allowed ?? true,
    provider: async () => (over.provider === undefined ? provider() : over.provider),
    onError: (step) => errors.push(step),
    rpc: async (fn, a) => {
      const asked = calls.includes(fn);
      calls.push(fn);
      args[fn] = a;
      if (fn === "billing_portal_ref") {
        const ref = asked && over.refAfter !== undefined ? over.refAfter : over.ref;
        return { data: ref === undefined ? REF : ref, error: err(over.refError) };
      }
      if (fn === "billing_state_apply") return { data: null, error: err(over.saveError) };
      if (fn === "payment_hold_state")
        return {
          data: over.hold === undefined ? { payments_on_hold: false } : over.hold,
          error: err(over.holdError),
        };
      if (fn === "billing_portal_opened") return { data: null, error: err(over.auditError) };
      return { data: null, error: null };
    },
  };
}

beforeEach(() => {
  calls = [];
  args = {};
  errors = [];
});

describe("openCardPage — refusals, in the order they are asked", () => {
  it("asks the database only after the press is counted", async () => {
    expect(await openCardPage(deps({ allowed: false }), WHO)).toEqual({
      ok: false,
      reason: "rate_limited",
    });
    expect(calls).toEqual([]);
  });

  it("someone else's sponsorship, an ended one and a missing one answer alike", async () => {
    expect(await openCardPage(deps({ ref: null }), WHO)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(calls).toEqual(["billing_portal_ref"]);
    expect(args["billing_portal_ref"]).toEqual({ _sponsorship: WHO.sponsorshipId, _user: "u1" });
  });

  it.each([
    ["payments on hold", { hold: { payments_on_hold: true } }],
    ["an unreadable hold", { hold: null }],
    ["a failed hold read", { holdError: "x" }],
    ["a stopped provider", { provider: null }],
    ["a failed reference read", { refError: "x" }],
  ])("%s says try later and asks the provider for nothing", async (_n, over) => {
    expect(await openCardPage(deps(over), WHO)).toEqual({ ok: false, reason: "try_later" });
    expect(calls).not.toContain("link");
    expect(calls).not.toContain("snapshot");
  });

  it("a provider with no card page says so", async () => {
    const bare = provider();
    delete bare.billingPortalLink;
    expect(await openCardPage(deps({ provider: bare }), WHO)).toEqual({
      ok: false,
      reason: "no_card_page",
    });
  });

  // صفحة المزوّد تعرض مشتريات بريد العميل كلّها: من دفع ببريد غيره لا يدخلها.
  it("a payer who is not the account gets no link, and the provider is asked for nothing", async () => {
    expect(await openCardPage(deps({ ref: OTHER }), WHO)).toEqual({
      ok: false,
      reason: "other_email",
    });
    expect(calls).toEqual(["billing_portal_ref"]);
    calls = [];
    expect(await openCardPage(deps({ ref: UNKNOWN, refAfter: OTHER }), WHO)).toEqual({
      ok: false,
      reason: "other_email",
    });
    expect(calls).not.toContain("link");
  });

  it("a payer still unknown after asking has no page, whatever customer the provider named", async () => {
    expect(await openCardPage(deps({ ref: UNKNOWN }), WHO)).toEqual({
      ok: false,
      reason: "no_card_page",
    });
    calls = [];
    expect(await openCardPage(deps({ ref: UNKNOWN, refAfter: REF, saveError: "x" }), WHO)).toEqual({
      ok: false,
      reason: "try_later",
    });
    expect(calls).not.toContain("link");
  });

  it("an unknown customer is asked for once, saved, and used; none at all has no page", async () => {
    const ref = UNKNOWN;
    const refAfter = { ...REF, customer_id: "cust_2" };
    let used = "";
    const asks = provider({
      billingPortalLink: async (a) => ((used = a.customerId), { url: LINK }),
    });
    expect(await openCardPage(deps({ ref, refAfter, provider: asks }), WHO)).toEqual({
      ok: true,
      url: LINK,
    });
    expect(used).toBe("cust_2");
    expect(calls.filter((c) => c === "snapshot")).toHaveLength(1);
    expect(args["billing_state_apply"]).toMatchObject({
      _sponsorship: WHO.sponsorshipId,
      _customer: "cust_2",
      _customer_email: "payer@example.test",
      _status: "active",
      _next_charge: "2027-01-10T00:00:00Z",
      _subscription_id: "sub_1",
    });
    const none = provider({
      subscriptionSnapshot: async () => ({
        status: "x",
        customerId: null,
        customerEmail: null,
        nextChargeAt: null,
      }),
    });
    expect(await openCardPage(deps({ ref, provider: none }), WHO)).toEqual({
      ok: false,
      reason: "no_card_page",
    });
  });

  it("an opening that cannot be written to the audit is not handed over", async () => {
    expect(await openCardPage(deps({ auditError: "x" }), WHO)).toEqual({
      ok: false,
      reason: "try_later",
    });
  });
});

describe("openCardPage — the link", () => {
  it("goes to its owner once, and neither it nor the customer id is written anywhere", async () => {
    const res = await openCardPage(deps(), WHO);
    expect(res).toEqual({ ok: true, url: LINK });
    expect(calls).toEqual([
      "billing_portal_ref",
      "payment_hold_state",
      "link",
      "billing_portal_opened",
    ]);
    expect(JSON.stringify(args)).not.toMatch(/cust_|creem\.io/);
  });

  it("a provider error names the step only: its text may carry the customer id", async () => {
    const broken = provider({
      billingPortalLink: async () => {
        throw new Error(`Creem 400: cust_1 ${LINK}`);
      },
    });
    expect(await openCardPage(deps({ provider: broken }), WHO)).toEqual({
      ok: false,
      reason: "try_later",
    });
    expect(errors).toEqual(["provider"]);
  });

  describe("with the real Creem adapter", () => {
    beforeEach(() => vi.stubEnv("CREEM_API_KEY", "creem_test_x"));
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });
    it.each([
      ["https://creem.io/my-orders/login/a", true],
      ["https://pay.creem.io/a", true],
      ["https://creem.io.evil.test/a", false],
      ["https://evil.test/creem.io", false],
      ["http://creem.io/a", false],
      ["javascript:alert(1)", false],
    ])("%s", async (url, ok) => {
      vi.stubGlobal("fetch", async () => Response.json({ customer_portal_link: url }));
      const res = await openCardPage(deps({ provider: creemProvider }), WHO);
      expect(res).toEqual(ok ? { ok: true, url } : { ok: false, reason: "try_later" });
      expect(JSON.stringify(errors)).not.toContain(url);
    });
  });
});
