import { describe, expect, it } from "vitest";

import type { LedgerMonth, LedgerPayment, SponsorshipLedger } from "@/lib/ledger.functions";
import { STORY_RECENT, storyEvents, storyYears } from "@/lib/sponsorship-story";

const payment = (over: Partial<LedgerPayment> = {}): LedgerPayment => ({
  invoice_no: "INV-1",
  provider: "creem",
  provider_payment_id: "tx_1",
  amount: 50,
  currency: "EUR",
  status: "paid",
  paid_at: "2026-11-03T08:00:00Z",
  receipt_url: null,
  ...over,
});

const month = (ym: string, over: Partial<LedgerMonth> = {}): LedgerMonth => ({
  month: ym,
  upcoming: false,
  due: 50,
  paid: 50,
  payment_status: "paid",
  delivery_status: "scheduled",
  delivered_at: null,
  payments: [payment({ invoice_no: `INV-${ym}`, paid_at: `${ym}-03T08:00:00Z` })],
  ...over,
});

const ledger = (
  months: LedgerMonth[],
  over: Partial<SponsorshipLedger> = {},
): SponsorshipLedger => ({
  sponsorship: {
    id: "s1",
    amount: 50,
    currency: "EUR",
    status: "active",
    type: "monthly",
    started_at: "2026-11-03T08:00:00Z",
    next_charge_at: null,
    is_anonymous: false,
    message: null,
    message_status: "none",
    created_at: "2026-11-03T07:59:00Z",
  },
  orphan: { id: "o1", code: "K-1", display_name: "مريم", country: "ألبانيا", age_band: "6-12" },
  months,
  totals: { paid: 0, months_paid: 0, months_delivered: 0 },
  ...over,
});

const NOW = new Date("2026-12-20T12:00:00Z");
const kinds = (l: SponsorshipLedger, reports = [] as Parameters<typeof storyEvents>[1]) =>
  storyEvents(l, reports, NOW).map((e) => e.kind);

describe("storyEvents", () => {
  it("tells one sponsorship from its newest event back to its first day", () => {
    const l = ledger([
      month("2026-11", {
        delivery_status: "delivered",
        delivered_at: "2026-11-13T09:00:00Z",
        payments: [
          payment({
            invoice_no: "INV-11",
            transfer: "delivered",
            sent_on: "2026-11-06",
            delivered_on: "2026-11-13",
          }),
        ],
      }),
      month("2026-12"),
    ]);
    const events = storyEvents(
      l,
      [{ id: "r1", period: "2026-Q4", published_at: "2026-12-10T10:00:00Z" }],
      NOW,
    );
    expect(events.map((e) => [e.kind, e.at.slice(0, 10)])).toEqual([
      ["report", "2026-12-10"],
      ["paid", "2026-12-03"],
      ["delivered", "2026-11-13"],
      ["started", "2026-11-03"],
    ]);
    // the finished earlier month is one row that still carries its days and its amount
    expect(events[2]!.steps).toEqual({
      paid: "2026-11-03T08:00:00Z",
      sent: "2026-11-06",
      amount: 50,
      currency: "EUR",
    });
  });

  it("keeps the newest month event by event, and a month with a refund row by row", () => {
    const done = (ym: string, over: Partial<LedgerPayment> = {}) =>
      month(ym, {
        delivery_status: "delivered",
        payments: [
          payment({
            paid_at: `${ym}-03T08:00:00Z`,
            sent_on: `${ym}-06`,
            delivered_on: `${ym}-13`,
            ...over,
          }),
        ],
      });
    const l = ledger([
      done("2026-10", { refunded_amount: 10, refunded_on: "2026-10-20" }),
      done("2026-11"),
      done("2026-12"),
    ]);
    const of = (ym: string) =>
      storyEvents(l, [], NOW)
        .filter((e) => e.month === ym)
        .map((e) => e.kind);
    expect(of("2026-12")).toEqual(["delivered", "sent", "paid"]);
    expect(of("2026-11")).toEqual(["delivered"]);
    expect(of("2026-10")).toEqual(["refunded", "delivered", "sent", "paid"]);
  });

  it("leaves out a report published before the sponsorship's first day", () => {
    const l = ledger([month("2026-11")]);
    expect(
      kinds(l, [{ id: "r0", period: "2026-10", published_at: "2026-11-01T00:00:00Z" }]),
    ).toEqual(["paid", "started"]);
  });

  it("carries what each row needs: the month to link to, the amount, the first delivery", () => {
    const l = ledger([
      month("2026-11", {
        delivery_status: "delivered",
        delivered_at: "2026-11-13T09:00:00Z",
        payments: [payment({ handed_amount: 5200, handed_currency: "ALL" })],
      }),
    ]);
    const events = storyEvents(l, [], NOW);
    const delivered = events.find((e) => e.kind === "delivered");
    expect(delivered).toMatchObject({
      month: "2026-11",
      first: true,
      handed: [{ amount: 5200, currency: "ALL" }],
    });
    expect(events.find((e) => e.kind === "paid")).toMatchObject({
      month: "2026-11",
      amount: 50,
      currency: "EUR",
    });
  });

  it("falls back to the month's delivery date when a payment carries none", () => {
    const l = ledger([
      month("2026-11", { delivery_status: "delivered", delivered_at: "2026-11-13T09:00:00Z" }),
    ]);
    const delivered = storyEvents(l, [], NOW).filter((e) => e.kind === "delivered");
    expect(delivered).toHaveLength(1);
    expect(delivered[0]!.at).toBe("2026-11-13T09:00:00Z");
  });

  it("says nothing about transfer or delivery where the child's country is not open", () => {
    const l = ledger(
      [
        month("2026-11", {
          delivery_status: "delivered",
          delivered_at: "2026-11-13T09:00:00Z",
          payments: [payment({ sent_on: "2026-11-06", delivered_on: "2026-11-13" })],
        }),
      ],
      { country_open: false },
    );
    expect(kinds(l)).toEqual(["paid", "started"]);
  });

  it("never invents a date: an unpaid, upcoming or undated month adds no row", () => {
    const l = ledger([
      month("2026-11", { payments: [payment({ status: "failed", paid_at: null })], paid: 0 }),
      month("2026-12", { payments: [payment({ status: "pending", paid_at: null })], paid: 0 }),
      month("2027-01", { upcoming: true, paid: 0, payments: [] }),
    ]);
    expect(kinds(l)).toEqual(["started"]);
  });

  it("tells a refund on the day it was returned, after the payment it belongs to", () => {
    const l = ledger([
      month("2026-11", {
        payments: [payment({ status: "refunded", refunded_amount: 50, refunded_on: "2026-11-20" })],
      }),
    ]);
    const events = storyEvents(l, [], NOW);
    expect(events.map((e) => e.kind)).toEqual(["refunded", "paid", "started"]);
    expect(events[0]).toMatchObject({ amount: 50, currency: "EUR", month: "2026-11" });
  });

  it("marks a year together only once the day has come", () => {
    const l = ledger([month("2025-12")], {
      sponsorship: { ...ledger([]).sponsorship, started_at: "2025-12-01T08:00:00Z" },
    });
    const events = storyEvents(l, [], NOW);
    expect(events[0]).toMatchObject({ kind: "anniversary", years: 1 });
    expect(storyEvents(l, [], new Date("2026-11-30T00:00:00Z")).map((e) => e.kind)).not.toContain(
      "anniversary",
    );
  });

  it("keeps a report without a publication date out, and ids unique", () => {
    const l = ledger([month("2026-11"), month("2026-12")]);
    const events = storyEvents(
      l,
      [
        { id: "r1", period: "2026-Q4", published_at: null },
        { id: "r2", period: "2026-11", published_at: "2026-12-01T00:00:00Z" },
      ],
      NOW,
    );
    expect(events.filter((e) => e.kind === "report")).toHaveLength(1);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
  });

  it("on one day reads forward in time from the bottom up", () => {
    const l = ledger([
      month("2026-11", {
        delivery_status: "delivered",
        delivered_at: null,
        payments: [
          payment({
            paid_at: "2026-11-03T08:00:00Z",
            sent_on: "2026-11-03",
            delivered_on: "2026-11-03",
          }),
        ],
      }),
    ]);
    expect(kinds(l)).toEqual(["delivered", "sent", "paid", "started"]);
  });
});

describe("storyYears", () => {
  it("names the year only where it changes, never on the first row", () => {
    const l = ledger([month("2025-12"), month("2026-01")], {
      sponsorship: { ...ledger([]).sponsorship, started_at: "2025-12-03T08:00:00Z" },
    });
    const events = storyEvents(l, [], new Date("2026-02-01T00:00:00Z"));
    expect(storyYears(events)).toEqual([null, "2025", null]);
  });
});

it("shows a handful first", () => {
  expect(STORY_RECENT).toBeGreaterThanOrEqual(4);
});
