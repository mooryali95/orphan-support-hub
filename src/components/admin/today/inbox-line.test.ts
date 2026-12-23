import { describe, expect, it } from "vitest";

import { inboxLine } from "./inbox-line";

/** ما تكتبه `admin_decision_inbox` كما هو، وما يُقرأ منه. */
const HELD =
  "كفالة محتجزة منذ أكثر من شهر · انتظروا، أو ردّوا ما لم يُرسل وأنهوها · 45.50 USD · شهر 2026-11، 2026-12";

describe("سطر بند الصندوق", () => {
  it("المبلغ بسنتاته ورمز عملته، والشهر باسمه", () => {
    const line = inboxLine("money_issue", HELD, "ar");
    expect(line).toMatch(/45\.50/);
    expect(line).not.toContain("USD");
    expect(line).not.toMatch(/2026-1[12]/);
    expect(line).not.toMatch(/شهر [\u0621-\u064A]+ شهر/);
    expect(line).toContain("نوفمبر 2026، ديسمبر 2026");
  });

  it("مرجع المزوّد يسقط من الصفّ ويبقى في اللوح", () => {
    const ref = "sub_tr_01JH8Z6Q4M2N7P9R3T5V";
    const raw = `مبلغ يجب رده عند مزوّد الدفع · 100.00 USD · ${ref}`;
    expect(inboxLine("money_issue", raw, "ar")).toContain(ref);
    expect(inboxLine("money_issue", raw, "ar", { brief: true })).not.toContain(ref);
    expect(inboxLine("money_issue", raw, "ar", { brief: true })).toContain("100");
  });

  it("رقم الإيصال والمرجع لا يُقرآن مبلغاً ولا شهراً", () => {
    const raw = "خصمٌ زائد · 35.00 SAR · إيصاله G-202612-68CA1374";
    expect(inboxLine("money_issue", raw, "ar", { brief: true })).toContain("G-202612-68CA1374");
  });

  it.each([
    ["donor", "foundation", "مؤسسة", "Foundation"],
    ["pledge", "institution", "لمؤسسة", "For an institution"],
    ["circle_role", "guardian", "الوليّ", "Guardian"],
    ["unlock", "archive", "خروج الطفل من البرنامج", "The child leaves the programme"],
    ["unlock", "0/2", "الموافقات 0 من 2", "0 of 2 approvals"],
    ["discrepancy", "اختلافٌ من wamy", "اختلافٌ من الندوة", "اختلافٌ من WAMY"],
  ] as const)("رمز القاعدة كلمةٌ في اللغتين: %s %s", (kind, raw, ar, en) => {
    expect(inboxLine(kind, raw, "ar")).toBe(ar);
    expect(inboxLine(kind, raw, "en")).toBe(en);
  });
});
