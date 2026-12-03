import { describe, expect, it } from "vitest";

import { withPayerFirst } from "./try-pay-currency";

const list = [
  { currency: "EUR", kind: "unified" as const },
  { currency: "USD", kind: "operating" as const },
];

describe("withPayerFirst", () => {
  it("puts the payer's currency first, once", () => {
    expect(withPayerFirst(list, "egp").map((p) => p.currency)).toEqual(["EGP", "EUR", "USD"]);
    expect(withPayerFirst(list, "USD")).toEqual([
      { currency: "USD", kind: "payer" },
      { currency: "EUR", kind: "unified" },
    ]);
  });
  it("keeps the list when no payer currency is known", () => {
    expect(withPayerFirst(list, null)).toEqual(list);
    expect(withPayerFirst(list, "??")).toEqual(list);
  });
});
