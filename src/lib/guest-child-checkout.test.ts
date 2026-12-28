import { describe, expect, it } from "vitest";

import { childStartRefusal } from "./payments.functions";
import { refuse } from "./start-refusals";

const NO_RECURRING_ROUTE = refuse("no_recurring_route").error;

describe("كفالة الضيف الشهرية: رسائل البدء", () => {
  it("تشرح كلّ رفضٍ بالعربية بلا شرطات ولا اسم طفل", () => {
    const codes = [
      "child_taken",
      "file_under_verification",
      "guest_amount_cap",
      "amount_out_of_range",
      "currency_not_payable",
      "country_not_active",
      "country_not_ready",
      "target_not_found",
      "anything_else",
    ];
    const texts = codes.map((code) => childStartRefusal(code).error);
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

describe("كفالة الضيف الشهرية: إغلاقٌ آمن عند تعذّر ربط الدفع", () => {
  it("لا يسلّم رابط الدفع إن لم يُخزَّن المزوّد والمسار على الدعم", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./payments.functions.ts", import.meta.url), "utf8");
    const at = src.indexOf('logServerError("guest_child_checkout.attach"');
    expect(at).toBeGreaterThan(0);
    const after = src.slice(at, at + 400);
    // ومن سبقه غيره إلى الطفل يُقال له سببه، وما عداه «تعذّر»: لا رابط في الحالين
    expect(after).toMatch(/return \{ ok: false, \.\.\.\(taken \?\? refuse\("start_failed"\)\) \}/);
    expect(after.indexOf("return { ok: false")).toBeLessThan(after.indexOf("checkoutUrl"));
  });
});
