import { describe, expect, it } from "vitest";

import { refundStateOf, thanksHeadline } from "./guest-thanks-state";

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
