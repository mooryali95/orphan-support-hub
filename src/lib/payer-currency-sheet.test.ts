import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { payCurrencyHint, withPayerCurrency } from "@/components/sponsorship/PayCurrency";
import { demoPayOptions } from "@/lib/pay-options";

const COPY = { payer: "عملة بلدك", noFx: "بلا تحويل" };

describe("عملة الدفع تتبع بلد الكافل لا بلد الطفل", () => {
  it("لا يُنسب أيّ خيار إلى بلد الطفل: التسوية والموحّدة بلا وسم", () => {
    expect(payCurrencyHint("operating", COPY)).toBeNull();
    expect(payCurrencyHint("unified", COPY)).toBeNull();
    expect(payCurrencyHint("need", COPY)).toBe("بلا تحويل");
    expect(payCurrencyHint("payer", COPY)).toBe("عملة بلدك");
    const src = readFileSync("src/components/sponsorship/PayCurrency.tsx", "utf8");
    expect(src).not.toMatch(/عملة بلد الطفل|Child's country currency|عملة الاحتياج/);
  });

  it("مريم في مصر: كافلٌ في أمريكا يرى الدولار افتراضاً موسوماً «عملة بلدك»", () => {
    const base = demoPayOptions("EG", "EUR");
    // USD here is the regional settlement currency, never presented as Egypt's
    expect(base.options.map((o) => o.currency)).toEqual(["EUR", "USD"]);
    const us = withPayerCurrency(base, "USD");
    expect(us.options).toEqual([
      { currency: "USD", kind: "payer" },
      { currency: "EUR", kind: "need" },
    ]);
    expect(us.needCurrency).toBe("EUR");
  });

  it("كافلٌ في منطقة اليورو: عملة بلده هي عملة الملفّ نفسها، أولاً", () => {
    const o = withPayerCurrency(demoPayOptions("EG", "EUR"), "eur");
    expect(o.options[0]).toEqual({ currency: "EUR", kind: "payer" });
  });

  it("عملة كافلٍ لا يُدفع بها (جنيه بلا سعر) أو مجهولة لا تغيّر شيئاً", () => {
    const base = demoPayOptions("EG", "EUR");
    expect(withPayerCurrency(base, "EGP")).toBe(base);
    expect(withPayerCurrency(base, null)).toBe(base);
    expect(base.options[0]).toEqual({ currency: "EUR", kind: "need" });
  });
});
