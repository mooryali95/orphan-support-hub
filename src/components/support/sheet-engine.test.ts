import { describe, expect, it } from "vitest";
import { keepCurrency, keepTarget, nextAmount } from "./sheet-engine";

describe("one SupportSheet engine", () => {
  const key = (t: { k: string }) => t.k;
  it("keeps the chosen recipient across a recreated target list", () => {
    const list = [{ k: "country:AL" }, { k: "institution:1" }];
    expect(
      keepTarget(
        list.map((x) => ({ ...x })),
        "institution:1",
        key,
      ),
    ).toEqual({
      k: "institution:1",
    });
  });
  it("falls back to the first recipient once the chosen one is gone", () => {
    expect(keepTarget([{ k: "country:AL" }], "institution:1", key)).toEqual({ k: "country:AL" });
  });
  it("keeps a payable chosen currency and drops one no longer offered", () => {
    const list = [{ currency: "EUR" }, { currency: "USD" }];
    expect(keepCurrency(list, "USD")).toBe("USD");
    expect(keepCurrency(list, "SAR")).toBe("EUR");
  });
  it("never replaces an amount the visitor edited", () => {
    expect(nextAmount(73, 50, true)).toBe(73);
    expect(nextAmount(25, 50, false)).toBe(50);
  });
});
