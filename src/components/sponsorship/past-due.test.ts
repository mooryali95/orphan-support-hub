/**
 * الشهر الذي لم يكتمل دفعه في مواضعه الثلاثة: شريط «يحتاج إجراءك»، ورأس صفحة الكفالة، وشهرُه في
 * الرحلة. الزرّ «حدّث بطاقتك» لما زال متعثّراً لدى المزوّد وحده، و«ادفع الآن» لكفالةٍ لم تبدأ.
 */
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { LedgerMonth, SponsorshipLedger } from "@/lib/ledger.functions";
import type { MySponsorship } from "@/lib/sponsorships.functions";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain["middleware"] = () => chain;
    chain["validator"] = () => chain;
    chain["handler"] = () => async () => null;
    return chain;
  },
  createIsomorphicFn: () => ({
    client: () => ({ server: () => () => "ar" }),
    server: () => ({ client: () => () => "ar" }),
  }),
}));
vi.mock("@/components/profile/OrphanProfilePanel", () => ({ OrphanProfilePanel: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { SponsorshipChildPage } = await import("./SponsorshipChildPage");
const { ActionStrip } = await import("./ActionStrip");

const ID = "11111111-1111-4111-8111-111111111111";
const ORPHAN = "22222222-2222-4222-8222-222222222222";

const failed = (month: string): LedgerMonth => ({
  month,
  upcoming: false,
  due: 50,
  paid: 0,
  payment_status: "failed",
  delivery_status: null,
  delivered_at: null,
});

type Status = MySponsorship["status"];

function client(status: Status, pastDue: string | null) {
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const ledger: SponsorshipLedger = {
    sponsorship: {
      id: ID,
      amount: 50,
      currency: "USD",
      status,
      type: "monthly",
      started_at: "2026-09-02T00:00:00Z",
      next_charge_at: null,
      is_anonymous: false,
      message: null,
      message_status: "none",
      created_at: "2026-09-01T00:00:00Z",
    },
    orphan: { id: ORPHAN, code: "C-7", display_name: "سلمى", country: "SN", age_band: "6-9" },
    // شهرٌ متعثّر قديم لا يدين به أحد، وآخر شهرٍ متعثّر
    months: [failed("2026-12"), failed("2026-10")],
    totals: { paid: 0, months_paid: 0, months_delivered: 0 },
  };
  qc.setQueryData(["ledger", ID], { ok: true, ledger });
  qc.setQueryData(["giving-state"], {
    ok: true,
    sponsorships: [{ id: ID, past_due_month: pastDue }],
  });
  qc.setQueryData(["reports", ORPHAN], { ok: true, reports: [] });
  qc.setQueryData(
    ["sponsor-qualification", ORPHAN],
    JSON.stringify({ allowed: true, programs: [], growth: [] }),
  );
  qc.setQueryData(["my-sponsorships"], { sponsorships: [], error: null });
  return qc;
}

/** النصّ بعد أن تصل الأجزاء المؤجّلة (زرّ البطاقة لا يُحمَّل إلا لمن تعثّر شهره) */
async function html(qc: QueryClient, node: ReactNode) {
  const { prelude } = await prerender(createElement(QueryClientProvider, { client: qc }, node));
  return (await new Response(prelude).text())
    .replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, " ")
    .replace(/[⁦-⁩]/g, "");
}
const page = (status: Status, pastDue: string | null) =>
  html(client(status, pastDue), createElement(SponsorshipChildPage, { sponsorshipId: ID }));
const strip = (status: Status, pastDue: string | null) =>
  html(
    client(status, pastDue),
    createElement(ActionStrip, {
      list: [
        {
          id: ID,
          amount: 50,
          currency: "USD",
          type: "monthly",
          status,
          created_at: "2026-09-01T00:00:00Z",
          orphan: { id: ORPHAN, display_name: "سلمى", code: "C-7" },
        } as MySponsorship,
      ],
      onPay: () => {},
      paying: null,
    }),
  );
const count = (text: string, what: string) => text.split(what).length - 1;

const TITLE = "لم يكتمل دفع كفالة سلمى عن ديسمبر 2026";
const CARD = "حدّث بطاقتك في صفحة الدفع الآمنة، وتعود كفالتك كما كانت.";

describe("the month still owed", () => {
  it("«أثري» names the month and offers the card page, never «pay now»", async () => {
    const text = await strip("active", "2026-12");
    expect(text).toContain(TITLE);
    expect(text).toContain(CARD);
    expect(count(text.replace(CARD, ""), "حدّث بطاقتك")).toBe(1);
    expect(text).not.toContain("ادفع الآن");
  });

  it("the sponsorship page says it above the child, and again on that month alone", async () => {
    const text = await page("active", "2026-12");
    expect(text.indexOf(TITLE)).toBeGreaterThanOrEqual(0);
    expect(text.indexOf(TITLE)).toBeLessThan(text.indexOf("لم تُعرض الصورة"));
    expect(count(text.replace(CARD, ""), "حدّث بطاقتك")).toBe(2);
    expect(text).not.toContain("ادفع الآن");
  });
});

describe("a failed month nobody owes", () => {
  it("«أثري» asks for nothing", async () => {
    expect((await strip("active", null)).trim()).toBe("");
  });
  it("the page keeps the month in the record with no button", async () => {
    const text = await page("active", null);
    expect(text).toContain("لم يكتمل دفع هذا الشهر. وإن خُصم منك عنه مبلغ فسيظهر هنا.");
    expect(text).not.toMatch(/حدّث بطاقتك|ادفع الآن/);
  });
});

it("a sponsorship that never started still offers to pay", async () => {
  expect(await strip("pending_payment", null)).toContain("ادفع الآن");
  const text = await page("pending_payment", null);
  expect(text).toContain("ادفع الآن");
  expect(text).not.toContain("حدّث بطاقتك");
});
