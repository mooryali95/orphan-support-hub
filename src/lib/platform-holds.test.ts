import { describe, expect, it } from "vitest";

import { holdActions, holdReasonOk, type HoldOverview } from "./platform-holds";

const base: HoldOverview = {
  payments_on_hold: true,
  email_on_hold: false,
  me: "a",
  pending: [],
  recent: [],
};

describe("holdActions", () => {
  it("offers a lift request and a re-apply while held with nothing pending", () => {
    expect(holdActions(base, "payments")).toEqual(["request", "reapply"]);
  });
  it("only offers re-apply once lifted", () => {
    expect(holdActions(base, "email")).toEqual(["reapply"]);
  });
  it("never lets the requester approve their own request", () => {
    const o = {
      ...base,
      pending: [
        { id: "r", hold: "payments" as const, reason: "x", requested_by: "a", requested_at: "" },
      ],
    };
    expect(holdActions(o, "payments")).toEqual(["wait_other", "reapply"]);
    expect(holdActions({ ...o, me: "b" }, "payments")).toEqual(["approve", "reapply"]);
  });
});

describe("holdReasonOk", () => {
  it("requires a real reason", () => {
    expect(holdReasonOk("  ab  ")).toBe(false);
    expect(holdReasonOk("اكتملت الخطوات")).toBe(true);
    expect(holdReasonOk("x".repeat(501))).toBe(false);
  });
});
