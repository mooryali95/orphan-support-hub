import { describe, expect, it } from "vitest";

import { derivedOnly, sampleError, sampleReasonOk } from "./sample";

describe("sample mark", () => {
  it("needs a written reason of 3 to 500 characters", () => {
    expect(sampleReasonOk("")).toBe(false);
    expect(sampleReasonOk("  ab  ")).toBe(false);
    expect(sampleReasonOk("حساب عرض")).toBe(true);
    expect(sampleReasonOk("x".repeat(501))).toBe(false);
  });
  it("maps known errors and folds the rest into failed", () => {
    expect(sampleError("forbidden")).toBe("forbidden");
    expect(sampleError("reason_required")).toBe("reason_required");
    expect(sampleError("boom")).toBe("failed");
  });
  it("tells a provider derived sample from a manual mark", () => {
    expect(derivedOnly({ marked: false, sample: true })).toBe(true);
    expect(derivedOnly({ marked: true, sample: true })).toBe(false);
    expect(derivedOnly({ marked: false, sample: false })).toBe(false);
  });
});
