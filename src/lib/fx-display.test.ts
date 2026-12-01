import { describe, expect, it } from "vitest";

import { displayFor, isFresh, rateDay, type FxQuote } from "./fx-display";

const now = new Date("2026-12-01T10:00:00Z");
const quote = (over: Partial<FxQuote> = {}): FxQuote => ({
  from: "USD",
  to: "EGP",
  rate: 50,
  as_of: "2026-11-30",
  fresh: true,
  max_age_days: 7,
  ...over,
});

describe("عملة العرض تتبع بلد الكافل", () => {
  it("عملة بلده هي عملة التحصيل: لا سطر تحويل", () => {
    expect(
      displayFor({ amount: 25, chargeCurrency: "EGP", localCurrency: "EGP", quote: null }),
    ).toEqual({
      kind: "same",
    });
  });

  it("سعرٌ صالح: مقابلٌ تقريبي بعملة بلده بتاريخ السعر", () => {
    expect(
      displayFor({ amount: 25, chargeCurrency: "USD", localCurrency: "EGP", quote: quote(), now }),
    ).toEqual({
      kind: "approx",
      snapshot: { currency: "EGP", amount: 1250, rate: 50, asOf: "2026-11-30" },
    });
  });

  it("سعرٌ غائب أو قديم أو لزوجٍ آخر: الخصم بعملة التحصيل وحده", () => {
    const base = { amount: 25, chargeCurrency: "USD", localCurrency: "EGP", now };
    expect(displayFor({ ...base, quote: null }).kind).toBe("charge_only");
    expect(displayFor({ ...base, quote: quote({ fresh: false, rate: null }) }).kind).toBe(
      "charge_only",
    );
    expect(displayFor({ ...base, quote: quote({ as_of: "2026-11-20" }) }).kind).toBe("charge_only");
    expect(displayFor({ ...base, quote: quote({ to: "PKR" }) }).kind).toBe("charge_only");
  });

  it("العمر الأقصى قابلٌ للضبط", () => {
    expect(isFresh(quote({ as_of: "2026-11-20", max_age_days: 14 }), now)).toBe(true);
    expect(isFresh(quote({ as_of: "2026-11-20", max_age_days: 7 }), now)).toBe(false);
  });

  it("تاريخ السعر بأرقامٍ ثابتة ومعزول", () => {
    expect(rateDay("2026-12-01", "ar")).toBe("\u20682026/12/01\u2069");
  });
});

describe("سطر الإيصال", () => {
  it("يذكر العملتين والسعر وتاريخه", async () => {
    const { receiptFxLine } = await import("./fx-display");
    const line = receiptFxLine(
      { currency: "EGP", amount: 1250, rate: 50, asOf: "2026-12-01" },
      { amount: 25, currency: "USD" },
      "ar",
      (a, c) => `${a} ${c}`,
    );
    expect(line).toContain("25 USD");
    expect(line).toContain("1250 EGP");
    expect(line).toContain("2026/12/01");
    expect(line).toContain("≈");
  });
});
