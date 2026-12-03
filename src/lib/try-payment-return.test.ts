import { describe, expect, it } from "vitest";

import { addGift, TRY_CURRENCY } from "@/lib/try-demo";
import { tryPaymentReturn } from "@/lib/try-payment-return";

describe("tryPaymentReturn", () => {
  it("shows what was paid, in its currency, with the cadence", () => {
    const g = addGift(
      {
        childId: "try-03",
        amount: 140,
        cadence: "one_time",
        paid: { amount: 7350, currency: "EGP", rate: 52.5, asOf: "2026-12-01", indicative: true },
      },
      null,
    );
    const r = tryPaymentReturn("try-03", "ar", [g]);
    expect(r).toMatchObject({
      state: "success",
      amount: 7350,
      currency: "EGP",
      cadence: "one_time",
    });
  });

  it("falls back to the file currency when paid in it", () => {
    const g = addGift({ childId: "try-03", amount: 50, cadence: "monthly" }, null);
    expect(tryPaymentReturn("try-03", "ar", [g])).toMatchObject({
      amount: 50,
      currency: TRY_CURRENCY,
      cadence: "monthly",
    });
  });
});
