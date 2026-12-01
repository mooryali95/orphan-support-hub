import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { LOCAL_CURRENCY, localCurrencyOf, PAYER_COUNTRIES } from "@/lib/local-currency";

describe("جدول العملات المحلية", () => {
  it("كاملٌ لكل دول ISO 3166-1 بعملات ISO 4217", () => {
    expect(PAYER_COUNTRIES).toHaveLength(249);
    for (const [c, cur] of Object.entries(LOCAL_CURRENCY)) {
      expect(c).toMatch(/^[A-Z]{2}$/);
      expect(cur).toMatch(/^[A-Z]{3}$/);
    }
    expect(localCurrencyOf("eg")).toBe("EGP");
    expect(localCurrencyOf("BR")).toBe("BRL");
    expect(localCurrencyOf("SN")).toBe("XOF");
    expect(localCurrencyOf("ZZ")).toBeNull();
  });

  it("يُحمَّل كسولاً: لا يستورده أحدٌ استيراداً ثابتاً خارج الاختبارات", () => {
    for (const f of [
      "src/lib/payer-country.ts",
      "src/components/payments/PayRoutePanel.tsx",
      "src/lib/fx-snapshot.server.ts",
      "src/lib/payment-routing.functions.ts",
    ]) {
      expect(readFileSync(f, "utf8")).not.toMatch(/^import[^;]*from "@\/lib\/local-currency"/m);
    }
  });
});
