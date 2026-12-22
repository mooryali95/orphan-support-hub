import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GuestReceipt } from "@/lib/guest-checkout.functions";
import type { PaymentReturn } from "@/lib/payment-return";

/** where the donor reads whose behalf the gift is on: the receipt, the return page, the statement */
const { receipt } = vi.hoisted(() => ({ receipt: vi.fn() }));
const GUEST = "99999999-9999-4999-8999-999999999999";
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
  useNavigate: () => () => {},
  createFileRoute: () => (options: object) => ({
    options,
    useSearch: () => ({ g: "99999999-9999-4999-8999-999999999999" }),
  }),
}));
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/guest-checkout.functions", () => ({
  getGuestReceipt: receipt,
  cancelGuestMonthly: vi.fn(),
  sendGuestClaimCode: vi.fn(),
  verifyGuestClaimCode: vi.fn(),
}));
vi.mock("@/lib/guest-claim.functions", () => ({ claimGuestSupport: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const page = (seed: [unknown[], unknown][], node: ReactNode) => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  for (const [key, value] of seed) client.setQueryData(key, value);
  return renderToStaticMarkup(createElement(QueryClientProvider, { client }, node));
};
const lines = (html: string) =>
  [...html.matchAll(/<p data-dedication-line[^>]*>([^<]*)<\/p>/g)].map((m) => m[1]);

afterEach(() => vi.unstubAllGlobals());

describe("the return page after paying", async () => {
  const { PaymentReturnView } = await import("@/components/payment/PaymentReturnView");
  const back = (over: Partial<PaymentReturn>) =>
    page(
      [
        [
          ["payment-return", "s1"],
          {
            state: "success",
            childName: "Amina",
            amount: 50,
            currency: "EUR",
            reference: "R-1",
            dedication: "mother",
            ...over,
          },
        ],
      ],
      createElement(PaymentReturnView, { sponsorshipId: "s1", nextTo: "/dashboard" }),
    );

  it("says it once for a payment that went through", () => {
    expect(lines(back({}))).toEqual(["هذا العطاء عن والدتك"]);
  });
  it("says nothing when it did not go through, when none was chosen, or for unknown text", () => {
    expect(lines(back({ state: "failed" }))).toEqual([]);
    expect(lines(back({ state: "expired" }))).toEqual([]);
    expect(lines(back({ dedication: null }))).toEqual([]);
    expect(back({ dedication: "فاطمة" as never })).not.toContain("فاطمة");
  });
});

describe("the yearly statement", async () => {
  const { AnnualStatement } = await import("@/components/sponsorship/AnnualStatement");
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "22222222-2222-4222-8222-222222222222";
  const ledger = (id: string, name: string) => ({
    ok: true,
    ledger: {
      sponsorship: { id, currency: "EUR" },
      orphan: { display_name: name, code: "C-7" },
      months: [
        {
          month: "2026-03",
          payments: [
            {
              invoice_no: `INV-${name}`,
              status: "paid",
              amount: 50,
              currency: "EUR",
              paid_at: "2026-03-02T00:00:00Z",
            },
          ],
        },
      ],
      totals: {},
    },
  });
  const year = (dedications: unknown) =>
    page(
      [
        [
          ["my-sponsorships"],
          { sponsorships: [A, B].map((id) => ({ id, status: "active" })), error: null },
        ],
        [["ledger", A], ledger(A, "Amina")],
        [["ledger", B], ledger(B, "Bilal")],
        [["gift-dedications"], dedications],
      ],
      createElement(AnnualStatement, { year: 2026, backTo: "/dashboard", yearHref: String }),
    );

  it("puts one line under that sponsorship alone", () => {
    const html = year({
      ok: true,
      items: { sponsorships: [{ id: B, relation: "father" }], pledges: [] },
    });
    expect(lines(html)).toEqual(["هذا العطاء عن والدك"]);
    const at = html.indexOf("data-dedication-line");
    expect(at).toBeGreaterThan(html.indexOf("Bilal"));
    expect(at).toBeLessThan(html.indexOf("INV-Bilal"));
  });
  it("stands without it when the choices could not be read", () => {
    const html = year({ ok: false, items: { sponsorships: [], pledges: [] } });
    expect(lines(html)).toEqual([]);
    expect(html).toContain("INV-Amina");
  });
});

describe("the guest's thanks page", async () => {
  const { Route } = await import("@/routes/support_.thanks");
  const Page = (Route as unknown as { options: { component: () => ReactNode } }).options.component;
  const base: GuestReceipt = {
    status: "paid",
    amount: 50,
    currency: "EUR",
    country: "SN",
    support_kind: "in_kind",
    receipt_no: "G-0001",
    paid_at: "2026-12-01T10:00:00Z",
    email_hint: null,
    claimable: false,
    receipt_emailed: false,
    dedication: "dear",
  };
  const thanks = async (over: Partial<GuestReceipt>) => {
    receipt.mockResolvedValue({ ok: true, receipt: { ...base, ...over } });
    const store = new Map([[`guest-claim:${GUEST}`, "token"]]);
    vi.stubGlobal("window", {
      location: { hash: "#t=" + "a".repeat(43), pathname: "/support/thanks", search: "" },
      history: { replaceState: () => {} },
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    let r: ReactTestRenderer | undefined;
    await act(async () => {
      r = create(createElement(Page));
    });
    await act(async () => void (await new Promise((done) => setTimeout(done, 5))));
    const shown = r!.root.findAll((n) => n.type === "p" && "data-dedication-line" in n.props);
    const headline = r!.root.findByType("h1").props["data-thanks-headline"];
    const said = shown.map((n) => n.children.join(""));
    await act(async () => r!.unmount());
    return { headline, said };
  };

  it("says it beside a payment that stands, in whole or in part", async () => {
    expect(await thanks({})).toEqual({ headline: "paid", said: ["هذا العطاء عن شخص عزيز عليك"] });
    expect(await thanks({ refund_state: "partial", refunded_amount: 20 })).toEqual({
      headline: "partially_refunded",
      said: ["هذا العطاء عن شخص عزيز عليك"],
    });
  });
  it("says nothing beside a refund in full, a review, a dispute or a payment still pending", async () => {
    expect((await thanks({ status: "refunded", refund_state: "full" })).said).toEqual([]);
    expect((await thanks({ status: "needs_review" })).said).toEqual([]);
    expect((await thanks({ status: "disputed" })).said).toEqual([]);
    expect((await thanks({ status: "pending_payment" })).said).toEqual([]);
    expect((await thanks({ dedication: null })).said).toEqual([]);
  });
});
