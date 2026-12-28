import { describe, expect, it } from "vitest";

import { refundSplit, refundStateOf, thanksHeadline } from "./guest-thanks-state";

describe("thanksHeadline", () => {
  it("says no token only once the link was read and had none", () => {
    expect(thanksHeadline(null, null)).toBe("no_token");
    expect(thanksHeadline(undefined, null)).toBe("pending");
  });
  it("waits while the payment is not confirmed", () => {
    expect(thanksHeadline("t", null)).toBe("pending");
    expect(thanksHeadline("t", { status: "pending_payment" })).toBe("pending");
  });
  it("follows paid, partial and full refunds", () => {
    expect(thanksHeadline("t", { status: "paid", refund_state: "none" })).toBe("paid");
    expect(thanksHeadline("t", { status: "paid", refund_state: "partial" })).toBe(
      "partially_refunded",
    );
    expect(thanksHeadline("t", { status: "refunded" })).toBe("refunded");
    expect(thanksHeadline("t", { status: "claimed", refunded_amount: 5 })).toBe(
      "partially_refunded",
    );
  });
  it("a payment made from an account arrives already linked and reads as paid", () => {
    expect(thanksHeadline("t", { status: "claimed" })).toBe("claimed");
    expect(thanksHeadline("t", { status: "claimed", by_account: true })).toBe("paid");
    expect(
      thanksHeadline("t", { status: "claimed", by_account: true, refund_state: "partial" }),
    ).toBe("partially_refunded");
    expect(thanksHeadline("t", { status: "refunded", by_account: true })).toBe("refunded");
    expect(thanksHeadline("t", { status: "needs_review", by_account: false })).toBe("needs_review");
  });
  it("never celebrates a payment under review", () => {
    expect(thanksHeadline("t", { status: "needs_review" })).toBe("needs_review");
    expect(thanksHeadline("t", { status: "disputed" })).toBe("disputed");
    expect(thanksHeadline("t", { status: "cancelled" })).toBe("cancelled");
  });
});

describe("refundStateOf", () => {
  it("prefers the server state and falls back to amount and status", () => {
    expect(refundStateOf({ status: "paid", refund_state: "partial" })).toBe("partial");
    expect(refundStateOf({ status: "paid", refunded_amount: 0 })).toBe("none");
    expect(refundStateOf({ status: "paid", refunded_amount: 3 })).toBe("partial");
    expect(refundStateOf({ status: "refunded" })).toBe("full");
  });
});

describe("refundSplit", () => {
  const split = (over: object) =>
    refundSplit({ status: "claimed", amount: 50, refunded_amount: 20, ...over });
  it("never calls support what was promised back", () => {
    expect(split({})).toEqual({ back: 20, returning: 0, kept: 30 });
    expect(split({ returning_amount: 30 })).toEqual({ back: 20, returning: 30, kept: 0 });
    expect(split({ returning_amount: 10 })).toEqual({ back: 20, returning: 10, kept: 20 });
  });
  it("says nothing of the rest beside a dispute, a review or a cancelled payment", () => {
    for (const status of ["disputed", "needs_review", "cancelled"] as const)
      expect(split({ status, returning_amount: 30 })).toEqual({ back: 20, returning: 0, kept: 0 });
  });
});
