import { describe, expect, it } from "vitest";

import { sheetPayCurrency, withPayerCurrency } from "@/components/sponsorship/PayCurrency";
import { tryPayOptionsFor } from "@/lib/try-sample-fx";

describe("التجربة: عملة بلد الكافل بأسعارٍ نموذجية", () => {
  it("مريم في التجربة: كافلٌ في مصر يرى الجنيه أوّلاً بسعرٍ نموذجي استرشادي", () => {
    const o = withPayerCurrency(tryPayOptionsFor({ co: "EG" }, "EGP"), "EGP");
    expect(o.options[0]).toEqual({ currency: "EGP", kind: "payer" });
    expect(sheetPayCurrency(o, null)).toBe("EGP");
    const rate = o.rates.find((r) => r.quote === "EGP");
    expect(rate).toMatchObject({ indicative: true, source: "sample:trial" });
    // ولا سعر نموذجي لعملةٍ غير مذكورة: تبقى الخيارات كما هي
    expect(tryPayOptionsFor({ co: "EG" }, "JPY").options.map((p) => p.currency)).toEqual([
      "EUR",
      "USD",
    ]);
  });

  it("تغيير «أدفع من» يغيّر العملة ما لم يخترها الكافل أو يكتب مبلغاً (فيُثبَّت)", () => {
    const eg = withPayerCurrency(tryPayOptionsFor({ co: "EG" }, "EGP"), "EGP");
    const pk = withPayerCurrency(tryPayOptionsFor({ co: "EG" }, "PKR"), "PKR");
    const pkKeepEg = withPayerCurrency(tryPayOptionsFor({ co: "EG" }, "PKR", "EGP"), "PKR");
    // untouched: follows the payer
    expect(sheetPayCurrency(eg, null)).toBe("EGP");
    expect(sheetPayCurrency(pk, null)).toBe("PKR");
    // picked or typed in EGP (pinned): stays EGP while EGP is payable
    const pinned = "EGP";
    expect(sheetPayCurrency(eg, pinned)).toBe("EGP");
    // ...and after moving «أدفع من» to Pakistan, the pinned EGP stays payable and chosen
    expect(sheetPayCurrency(pkKeepEg, pinned)).toBe("EGP");
    expect(pkKeepEg.options[0]).toEqual({ currency: "PKR", kind: "payer" });
    // picked USD explicitly: the payer's country change never moves it
    expect(sheetPayCurrency(pk, "USD")).toBe("USD");
  });
});
