import { describe, expect, it } from "vitest";

import { monthState, refundOf, type LedgerMonth } from "./ledger.functions";
import { pledgeRefusal } from "./support.functions";

const base: LedgerMonth = {
  month: "2026-10",
  upcoming: false,
  due: 40,
  paid: 0,
  payment_status: null,
  delivery_status: null,
  delivered_at: null,
};

describe("حالة شهر الكفالة", () => {
  it("القادم قادمٌ مهما كان غيره", () => {
    expect(monthState({ ...base, upcoming: true, paid: 40 }).tone).toBe("wait");
  });
  it("الوصول الموثّق يتقدّم على الدفع", () => {
    expect(monthState({ ...base, paid: 40, delivery_status: "delivered" }).label).toContain("وصل");
  });
  it("المحوَّل بانتظار تأكيد الوصول", () => {
    expect(monthState({ ...base, paid: 40, delivery_status: "transferred" }).tone).toBe("progress");
  });
  it("المدفوع بلا تحويل", () => {
    expect(monthState({ ...base, paid: 40 }).label).toContain("دُفع");
  });
  it("الفشل يُذكر ولا يُخفى", () => {
    expect(monthState({ ...base, payment_status: "failed" }).tone).toBe("issue");
  });
  it("ما رُدّ كلّه لا يُقال إنه بانتظار الدفع", () => {
    expect(monthState({ ...base, payment_status: "refunded" }).label).toBe("رُدّ المبلغ إليك");
    expect(monthState({ ...base, payment_status: "refunded" }, "en").label).toBe("Refunded to you");
  });
  it("لا شيء بعد: بانتظار الدفع", () => {
    expect(monthState(base).label).toBe("بانتظار الدفع");
  });
});

describe("refundOf — ما دُفع وما رُدّ منه", () => {
  it("says nothing when nothing was returned", () => {
    expect(refundOf({ ...base, paid: 50 })).toBeNull();
    expect(refundOf({ ...base, paid: 50, net: 50, refunded_amount: 0 })).toBeNull();
    expect(refundOf({ amount: 50 })).toBeNull();
  });
  it("gives what was paid and what came back, a full refund included", () => {
    expect(refundOf({ ...base, paid: 50, net: 40, refunded_amount: 10 })).toEqual({
      paid: 50,
      back: 10,
    });
    // refunded in full: the month's `paid` is already zero in the ledger
    expect(refundOf({ ...base, paid: 0, net: 0, refunded_amount: 50 })).toEqual({
      paid: 50,
      back: 50,
    });
    expect(refundOf({ amount: 45, refunded_amount: 5.05 })).toEqual({
      paid: 45,
      back: 5.05,
    });
  });
});

describe("رسائل أخطاء الدعم", () => {
  it("تترجم رموز القاعدة إلى جملٍ مفهومة", () => {
    expect(pledgeRefusal("country_not_active").error).toContain("لم يُفتح");
    expect(pledgeRefusal("target_not_found").error).toContain("غير متاح");
    expect(pledgeRefusal("something else").error).toContain("تعذّر");
  });
});
