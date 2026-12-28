import { describe, expect, it } from "vitest";

import type { LedgerMonth, LedgerPayment, SponsorshipLedger } from "@/lib/ledger.functions";
import type { MySponsorship } from "@/lib/sponsorships.functions";
import {
  actionItems,
  childMilestones,
  coverageWith,
  deliveredShare,
  endsOn,
  journeyByMonth,
  packageLine,
  paidThrough,
  resumesOn,
  statementFor,
  statementYears,
  stepReached,
} from "./sponsor-center";

const pay = (o: Partial<LedgerPayment> & Pick<LedgerPayment, "invoice_no">): LedgerPayment => ({
  provider: "creem",
  provider_payment_id: null,
  amount: 50,
  currency: "EUR",
  status: "paid",
  paid_at: null,
  receipt_url: null,
  ...o,
});
const month = (o: Partial<LedgerMonth> & Pick<LedgerMonth, "month">): LedgerMonth => ({
  upcoming: false,
  due: 50,
  paid: 0,
  payment_status: null,
  delivery_status: null,
  delivered_at: null,
  ...o,
});
const ledger = (
  id: string,
  months: LedgerMonth[],
  o: Partial<SponsorshipLedger["sponsorship"]> = {},
): SponsorshipLedger => ({
  sponsorship: {
    id,
    amount: 50,
    currency: "EUR",
    status: "active",
    type: "monthly",
    started_at: "2025-03-10T00:00:00Z",
    next_charge_at: null,
    is_anonymous: false,
    message: null,
    message_status: "none",
    created_at: "2025-03-01T00:00:00Z",
    ...o,
  },
  orphan: {
    id: `o-${id}`,
    code: `C-${id}`,
    display_name: `Child ${id}`,
    country: null,
    age_band: "6-9",
  },
  months,
  totals: { paid: 0, months_paid: 0, months_delivered: 0 },
});
const sp = (o: Partial<MySponsorship> & Pick<MySponsorship, "id">): MySponsorship => ({
  amount: 50,
  currency: "EUR",
  type: "monthly",
  status: "active",
  created_at: "2026-01-01T00:00:00Z",
  started_at: "2026-01-01T00:00:00Z",
  ended_at: null,
  end_reason: null,
  cancel_effective_at: null,
  paused_until: null,
  provider_subscription_id: null,
  orphan: { id: "o1", display_name: "A", code: "C1", monthly_need: 200, funded_monthly: 100 },
  ...o,
});

describe("statementFor — سجلّ التبرّعات", () => {
  const eur = ledger("a", [
    month({
      month: "2025-12",
      payments: [pay({ invoice_no: "I-1", paid_at: "2025-12-03T00:00:00Z" })],
    }),
    month({
      month: "2026-01",
      payments: [
        pay({ invoice_no: "I-2", paid_at: "2026-01-03T00:00:00Z" }),
        pay({ invoice_no: "I-3", status: "refunded", amount: 20, paid_at: "2026-01-04T00:00:00Z" }),
        pay({ invoice_no: "I-4", status: "failed" }),
        pay({ invoice_no: "I-5", status: "pending" }),
        pay({ invoice_no: "I-6", status: "disputed", paid_at: "2026-01-09T00:00:00Z" }),
      ],
    }),
    month({
      month: "2026-02",
      payments: [pay({ invoice_no: "I-7", amount: 50.5, paid_at: "2026-02-02T00:00:00Z" })],
    }),
  ]);
  const usd = ledger("b", [
    month({
      month: "2026-01",
      payments: [
        pay({ invoice_no: "U-1", currency: "USD", amount: 70, paid_at: "2026-01-05T00:00:00Z" }),
      ],
    }),
  ]);

  it("counts only paid invoices of the year, per currency, never summed across currencies", () => {
    const s = statementFor(2026, [eur, usd]);
    expect(s.totals).toEqual([
      { currency: "EUR", received: 120.5, refunded: 20, net: 100.5 },
      { currency: "USD", received: 70, refunded: 0, net: 70 },
    ]);
  });

  it("lists refunded invoices separately and subtracts them", () => {
    const s = statementFor(2026, [eur]);
    const a = s.children[0]!;
    expect(a.paid.map((p) => p.invoice_no)).toEqual(["I-2", "I-3", "I-7"]);
    expect(a.refunded.map((p) => p.invoice_no)).toEqual(["I-3"]);
    expect(s.totals[0]!.net).toBe(100.5);
  });

  it("subtracts the part returned from a paid invoice and keeps the invoice as issued", () => {
    const part = ledger("p", [
      month({
        month: "2026-03",
        payments: [
          pay({ invoice_no: "P-1", amount: 50, refunded_amount: 5.05, paid_at: "2026-03-02" }),
          pay({ invoice_no: "P-2", amount: 30, refunded_amount: 0, paid_at: "2026-03-03" }),
          // a full refund carries the whole amount as refunded: counted once, not twice
          pay({
            invoice_no: "P-3",
            status: "refunded",
            refunded_amount: 50,
            paid_at: "2026-03-04",
          }),
        ],
      }),
    ]);
    const s = statementFor(2026, [part]);
    expect(s.children[0]!.paid.map((p) => [p.invoice_no, p.amount])).toEqual([
      ["P-1", 50],
      ["P-2", 30],
      ["P-3", 50],
    ]);
    expect(s.children[0]!.refunded.map((p) => [p.invoice_no, p.amount])).toEqual([
      ["P-1", 5.05],
      ["P-3", 50],
    ]);
    expect(s.totals).toEqual([{ currency: "EUR", received: 130, refunded: 55.05, net: 74.95 }]);
  });

  it("a refunded line carries the day it went back and its credit note, not the payment's", () => {
    const part = ledger("p", [
      month({
        month: "2026-03",
        payments: [
          pay({
            invoice_no: "P-1",
            refunded_amount: 5,
            paid_at: "2026-03-02",
            refunded_on: "2026-04-09T08:00:00Z",
            credit_note_no: "CN-2026-000004",
          }),
          // 22:30 UTC on 31 December is already January in Riyadh
          pay({ invoice_no: "P-2", paid_at: "2026-12-31T22:30:00Z" }),
        ],
      }),
    ]);
    const s = statementFor(2026, [part]);
    expect(s.children[0]!.refunded[0]).toMatchObject({
      invoice_no: "P-1",
      amount: 5,
      refundedOn: "2026-04-09T08:00:00Z",
      creditNote: "CN-2026-000004",
    });
    expect(s.children[0]!.paid.map((p) => p.invoice_no)).toEqual(["P-1"]);
  });

  it("a child whose only invoice was returned still shows what was paid, and the lines add up to the totals", () => {
    const back = ledger("r", [
      month({
        month: "2026-04",
        payments: [
          pay({
            invoice_no: "R-1",
            status: "refunded",
            refunded_amount: 50,
            paid_at: "2026-04-02",
          }),
        ],
      }),
    ]);
    const only = statementFor(2026, [back]).children[0]!;
    expect(only.paid.map((p) => p.invoice_no)).toEqual(["R-1"]);
    const all = statementFor(2026, [eur, back]);
    const sum = (k: "paid" | "refunded") =>
      all.children.flatMap((c) => c[k]).reduce((n, p) => n + p.amount, 0);
    expect([sum("paid"), sum("refunded")]).toEqual([
      all.totals[0]!.received,
      all.totals[0]!.refunded,
    ]);
  });

  it("leaves failed, pending and disputed invoices out", () => {
    const all = statementFor(2026, [eur]).children.flatMap((c) => [...c.paid, ...c.refunded]);
    expect(all.map((p) => p.invoice_no)).not.toContain("I-4");
    expect(all.map((p) => p.invoice_no)).not.toContain("I-5");
    expect(all.map((p) => p.invoice_no)).not.toContain("I-6");
  });

  it("money that never started a sponsorship is on its way back, not a donation", () => {
    for (const state of ["returning", "returned", "checking", "recorded", "ended"] as const) {
      const never = { ...eur, request: { id: "a", state } };
      expect(statementFor(2026, [never]), state).toMatchObject({ children: [], totals: [] });
      expect(statementYears([never])).toEqual([]);
      expect(statementFor(2026, [never, usd])).toEqual(statementFor(2026, [usd]));
    }
  });

  it("keeps years apart and omits children with nothing in the year", () => {
    expect(statementFor(2025, [eur, usd]).children.map((c) => c.sponsorshipId)).toEqual(["a"]);
    expect(statementFor(2024, [eur]).children).toEqual([]);
    expect(statementYears([eur, usd])).toEqual([2026, 2025]);
  });
});

describe("packageLine — خطّ الطرد", () => {
  it("follows the recorded delivery only", () => {
    expect(packageLine(month({ month: "2026-01" })).reached).toBeNull();
    expect(packageLine(month({ month: "2026-01", paid: 50 })).reached).toBe("scheduled");
    expect(packageLine(month({ month: "2026-01", delivery_status: "transferred" })).reached).toBe(
      "transferred",
    );
    const d = packageLine(month({ month: "2026-01", paid: 50, delivery_status: "delivered" }));
    expect(d.reached).toBe("delivered");
    expect(stepReached(d, "scheduled") && stepReached(d, "transferred")).toBe(true);
  });

  it("flags failed and disputed months, and says refunded plainly", () => {
    expect(packageLine(month({ month: "2026-01", payment_status: "failed" })).issue).toBe("failed");
    expect(packageLine(month({ month: "2026-01", payment_status: "disputed" })).issue).toBe(
      "disputed",
    );
    expect(packageLine(month({ month: "2026-01", payment_status: "refunded" })).refunded).toBe(
      true,
    );
  });
});

describe("actionItems — شريط الإجراء", () => {
  const now = new Date("2026-03-01T00:00:00Z");
  it("is empty when nothing needs the sponsor", () => {
    expect(actionItems([sp({ id: "a" })], {}, {}, now)).toEqual([]);
  });
  it("lists pending payments, failed months and pauses that end soon; never ended ones", () => {
    const items = actionItems(
      [
        sp({ id: "p", status: "pending_payment" }),
        sp({ id: "f" }),
        sp({ id: "z", status: "paused", paused_until: "2026-03-10T00:00:00Z" }),
        // طُلب إنهاؤها: لا تُستأنف، فلا موعدَ يُقال
        sp({
          id: "ending",
          status: "paused",
          paused_until: "2026-03-10T00:00:00Z",
          cancel_effective_at: "2026-03-20T00:00:00Z",
        }),
        sp({ id: "far", status: "paused", paused_until: "2026-05-10T00:00:00Z" }),
        sp({ id: "x", status: "cancelled" }),
      ],
      {
        f: ledger("f", [month({ month: "2026-02", payment_status: "failed" })]),
        x: ledger("x", [month({ month: "2026-02", payment_status: "failed" })]),
      },
      { f: "2026-02", x: "2026-02", z: null },
      now,
    );
    expect(items).toEqual([
      { kind: "pending", sponsorshipId: "p" },
      { kind: "failed", sponsorshipId: "f", month: "2026-02" },
      { kind: "resumes", sponsorshipId: "z", on: "2026-03-10T00:00:00Z" },
    ]);
  });
  it("a failed month nobody owes any more asks for nothing; the one still owed asks once", () => {
    const list = [sp({ id: "f" })];
    const books = {
      f: ledger("f", [
        month({ month: "2026-02", payment_status: "failed" }),
        month({ month: "2025-11", payment_status: "failed" }),
      ]),
    };
    expect(actionItems(list, books, {}, now)).toEqual([]);
    expect(actionItems(list, books, { f: "2026-02" }, now)).toEqual([
      { kind: "failed", sponsorshipId: "f", month: "2026-02" },
    ]);
  });
  it("a disputed month still comes from the ledger", () => {
    const books = { f: ledger("f", [month({ month: "2026-01", payment_status: "disputed" })]) };
    expect(actionItems([sp({ id: "f" })], books, {}, now)).toEqual([
      { kind: "disputed", sponsorshipId: "f", month: "2026-01" },
    ]);
  });

  it("asks for a stopped charge only once it is the donor's to continue", () => {
    const list = [sp({ id: "p", status: "paused" }), sp({ id: "a" })];
    expect(actionItems(list, {}, {}, now, { p: "stopped" })).toEqual([]);
    expect(actionItems(list, {}, {}, now, { p: "released", a: "released" })).toEqual([
      { kind: "released", sponsorshipId: "p" },
    ]);
    // ربطها بعد مهلتها: متابعتها بيده كذلك
    expect(actionItems(list, {}, {}, now, { p: "late" })).toEqual([
      { kind: "released", sponsorshipId: "p" },
    ]);
  });
});

describe("childMilestones and journeyByMonth", () => {
  const l = ledger("a", [
    month({ month: "2025-03", paid: 50, delivery_status: "delivered" }),
    month({ month: "2025-04", paid: 50, delivery_status: "delivered" }),
    month({ month: "2026-04", paid: 50, delivery_status: "transferred" }),
    month({ month: "2026-05", upcoming: true }),
  ]);
  it("derives the first delivered month and the anniversaries that have come", () => {
    expect(childMilestones(l, new Date("2026-04-01T00:00:00Z"))).toEqual([
      { kind: "first_delivered", month: "2025-03" },
      { kind: "anniversary", years: 1, on: "2026-03-10T00:00:00.000Z" },
    ]);
    expect(
      childMilestones(l, new Date("2027-03-11T00:00:00Z")).filter((m) => m.kind === "anniversary"),
    ).toHaveLength(2);
  });
  it("groups every event by month, newest first, without upcoming months", () => {
    const g = journeyByMonth(
      l,
      [{ id: "r1", period: "April", published_at: "2026-04-02T00:00:00Z" }],
      { "2025-04": ["Unit 1"] },
      new Date("2026-04-20T00:00:00Z"),
    );
    expect(g.map((x) => x.month)).toEqual(["2026-04", "2026-03", "2025-04", "2025-03"]);
    expect(g[0]!.events.map((e) => e.kind).sort()).toEqual(["month", "report"]);
  });
});

describe("evidence and management", () => {
  it("phrases evidence by month counts", () => {
    expect(deliveredShare({ paid: 0, months_paid: 9, months_delivered: 8 })).toEqual({
      delivered: 8,
      paid: 9,
      all: false,
    });
    expect(deliveredShare({ paid: 0, months_paid: 0, months_delivered: 0 }).all).toBe(false);
  });
  it("computes the resume and end dates as the database does", () => {
    const now = new Date("2026-03-15T00:00:00Z");
    expect(resumesOn("2026-04-01T00:00:00Z", 2, now)).toBe("2026-06-01T00:00:00.000Z");
    expect(resumesOn(null, 1, now)).toBe("2026-04-15T00:00:00.000Z");
    expect(endsOn({ status: "pending_payment" }, "2026-04-01T00:00:00Z", now).immediate).toBe(true);
    expect(endsOn({ status: "active" }, "2026-04-01T00:00:00Z", now)).toEqual({
      at: "2026-04-01T00:00:00.000Z",
      immediate: false,
    });
  });
  it("says the end date the server will write, not the next charge the provider plans", () => {
    const now = new Date("2026-12-23T09:00:00Z");
    const l = (o: Partial<SponsorshipLedger["sponsorship"]>) =>
      ({ sponsorship: { next_charge_at: "2026-12-25T00:00:00Z", ...o } }) as SponsorshipLedger;
    const day = (x: SponsorshipLedger | null) =>
      endsOn({ status: "active" }, paidThrough(x), now).at.slice(0, 10);
    expect(day(l({ paid_through: "2027-01-23T00:00:00Z" }))).toBe("2027-01-23");
    // nothing paid ahead ends today; only the trial, which has no such field, reads its next charge
    expect(day(l({ paid_through: null }))).toBe("2026-12-23");
    expect(day(l({}))).toBe("2026-12-25");
    expect(day(null)).toBe("2026-12-23");
  });
  it("shows the coverage effect of a new amount", () => {
    expect(coverageWith(sp({ id: "a" }), 50)).toBe(50);
    expect(coverageWith(sp({ id: "a" }), 20)).toBe(35);
    expect(coverageWith(sp({ id: "a", status: "pending_payment" }), 50)).toBe(75);
    expect(coverageWith(sp({ id: "a" }), 500)).toBe(100);
  });
});
