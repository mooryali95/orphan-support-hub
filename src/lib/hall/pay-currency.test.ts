import { describe, expect, it } from "vitest";

import { hallPanelCurrency, hallPayCurrencies, hallPresets } from "@/lib/hall/pay-currency";

const BASE = [25, 50, 100];

describe("hall support panel currency", () => {
  it("puts a Saudi visitor's SAR first with its local presets, never EUR", () => {
    const list = hallPayCurrencies(["EUR", "USD"], "SAR");
    expect(list).toEqual(["SAR", "EUR", "USD"]);
    const cur = hallPanelCurrency(list, null);
    expect(cur).toBe("SAR");
    expect(hallPresets(cur, BASE)).toEqual([100, 200, 400]);
  });

  it("keeps the file currency first, unconverted, when the payer is unknown", () => {
    const list = hallPayCurrencies(["EUR", "USD"], null);
    expect(list).toEqual(["EUR", "USD"]);
    expect(hallPanelCurrency(list, null)).toBe("EUR");
    expect(hallPresets("EUR", BASE)).toEqual([25, 50, 100]);
  });

  it("uses the general presets for a currency with no local figures", () => {
    expect(hallPresets("PKR", BASE)).toEqual(BASE);
  });

  it("keeps a currency the visitor pinned when the payer country arrives late", () => {
    const list = hallPayCurrencies(["EUR", "USD"], "SAR");
    expect(hallPanelCurrency(list, "USD")).toBe("USD");
    expect(hallPanelCurrency(list, "GBP")).toBe("SAR");
  });

  it("ignores a malformed payer currency", () => {
    expect(hallPayCurrencies(["EUR"], "sa")).toEqual(["EUR"]);
    expect(hallPayCurrencies(["EUR", "SAR"], "sar")).toEqual(["SAR", "EUR"]);
  });
});
