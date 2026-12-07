import { describe, expect, it } from "vitest";

import {
  amountActions,
  amountInputOk,
  amountVerdict,
  parsePublished,
  suggestedAmount,
  type AmountRow,
} from "./sponsorship-amounts";

const pub = { scope: "LK", amounts: [{ currency: "USD", amount: 40 }] };

describe("sponsorship amounts", () => {
  it("mirrors sponsorship_amount_check: none, ok, below, currency, never converting", () => {
    expect(amountVerdict({ scope: null, amounts: [] }, "USD", 7)).toBe("none");
    expect(amountVerdict(null, "USD", 7)).toBe("none");
    expect(amountVerdict(pub, "USD", 40)).toBe("ok");
    expect(amountVerdict(pub, "usd", 55)).toBe("ok");
    expect(amountVerdict(pub, "USD", 39)).toBe("below");
    expect(amountVerdict(pub, "EUR", 1000)).toBe("currency");
  });

  it("fixed mode accepts exactly the published amount, above and below refused", () => {
    const fixed = {
      scope: "SN",
      amounts: [{ currency: "USD", amount: 50, mode: "fixed" as const }],
    };
    expect(amountVerdict(fixed, "USD", 50)).toBe("ok");
    expect(amountVerdict(fixed, "USD", 51)).toBe("above");
    expect(amountVerdict(fixed, "USD", 49)).toBe("below");
    expect(amountVerdict(fixed, "EUR", 50)).toBe("currency");
    expect(parsePublished(fixed).amounts[0]?.mode).toBe("fixed");
    expect(
      parsePublished({ scope: "SN", amounts: [{ currency: "USD", amount: 5, mode: "x" }] })
        .amounts[0]?.mode,
    ).toBe("minimum");
  });

  it("suggests the pay currency's amount, else a published payable currency, else nothing", () => {
    const two = { scope: "PK", amounts: [{ currency: "PKR", amount: 9000 }, ...pub.amounts] };
    expect(suggestedAmount(two, "PKR", ["PKR", "USD"])).toEqual({ currency: "PKR", amount: 9000 });
    expect(suggestedAmount(two, "GBP", ["GBP", "USD"])).toEqual({ currency: "USD", amount: 40 });
    expect(suggestedAmount(two, "GBP", ["GBP"])).toBeNull();
    expect(suggestedAmount(null, "USD", ["USD"])).toBeNull();
  });

  it("reads only well formed published rows", () => {
    expect(parsePublished(null)).toEqual({ scope: null, amounts: [] });
    expect(
      parsePublished({
        scope: "DEFAULT",
        amounts: [
          { currency: "USD", amount: "35", effective_from: "2026-12-01" },
          { currency: "usd", amount: 1 },
          { currency: "EUR", amount: "x" },
        ],
      }),
    ).toEqual({
      scope: "DEFAULT",
      amounts: [{ currency: "USD", amount: 35, mode: "minimum", effective_from: "2026-12-01" }],
    });
  });

  it("accepts whole amounts from 5 to 100000 only", () => {
    expect(amountInputOk("40")).toBe(true);
    expect(amountInputOk("4")).toBe(false);
    expect(amountInputOk("40.5")).toBe(false);
    expect(amountInputOk("100001")).toBe(false);
  });

  it("offers publish only to an admin who did not write the submitted version", () => {
    const row = { status: "submitted", can_publish: false } as AmountRow;
    expect(amountActions(row)).toMatchObject({ publish: false, waitOther: true, edit: true });
    expect(amountActions({ ...row, can_publish: true })).toMatchObject({ publish: true });
    expect(amountActions({ ...row, status: "draft" })).toMatchObject({
      submit: true,
      publish: false,
    });
    expect(amountActions({ ...row, status: "retired" })).toMatchObject({
      edit: false,
      retire: false,
    });
  });
});
