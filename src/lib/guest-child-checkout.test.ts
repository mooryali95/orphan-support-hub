import { describe, expect, it } from "vitest";

import { childStartError, NO_RECURRING_ROUTE } from "./payments.functions";

describe("كفالة الضيف الشهرية: رسائل البدء", () => {
  it("تشرح كلّ رفضٍ بالعربية بلا شرطات ولا اسم طفل", () => {
    const codes = [
      "child_taken",
      "file_under_verification",
      "guest_amount_cap",
      "amount_out_of_range",
      "currency_not_payable",
      "country_not_active",
      "target_not_found",
      "anything_else",
    ];
    const texts = codes.map(childStartError);
    expect(new Set(texts).size).toBe(codes.length);
    for (const text of [...texts, NO_RECURRING_ROUTE]) {
      expect(text).toMatch(/[؀-ۿ]/);
      expect(text).not.toMatch(/[—–]/);
    }
  });

  it("بلا مسارٍ متكرّر تعرض الدعم لمرّة أو التسجيل، ولا تحويلاً يدوياً", () => {
    expect(NO_RECURRING_ROUTE).toMatch(/مرّةً واحدة/);
    expect(NO_RECURRING_ROUTE).toMatch(/التسجيل/);
    expect(NO_RECURRING_ROUTE).not.toMatch(/تحويل/);
  });
});
