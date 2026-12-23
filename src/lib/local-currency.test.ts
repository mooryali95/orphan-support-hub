import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  LOCAL_CURRENCY,
  localCurrencyOf,
  PAYER_COUNTRIES,
  payerCountriesIn,
} from "@/lib/local-currency";
import { countryName } from "@/lib/countries";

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

  it("قائمة «أدفع من»: الخليج أوّلاً ثم بترتيب الأسماء بلغة القارئ، بلا نقصٍ ولا تكرار (S17)", () => {
    for (const locale of ["ar", "en"]) {
      const list = payerCountriesIn(locale);
      expect(list.slice(0, 6)).toEqual(["SA", "AE", "KW", "QA", "BH", "OM"]);
      expect([...list].sort()).toEqual([...PAYER_COUNTRIES].sort());
      const names = list.slice(6).map((c) => countryName(c, locale));
      expect(names).toEqual([...names].sort(new Intl.Collator(locale).compare));
    }
    expect(readFileSync("src/components/payments/PayRoutePanel.tsx", "utf8")).toContain(
      "currencyTable?.payerCountriesIn(locale)",
    );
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
