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

import { samplePanel } from "./sample";

describe("sample panel state", () => {
  it("hides only on forbidden and shows a retry on any other failure", () => {
    expect(
      samplePanel({ isPending: false, isError: false, data: { ok: false, error: "forbidden" } }),
    ).toBe("hidden");
    expect(
      samplePanel({ isPending: false, isError: false, data: { ok: false, error: "failed" } }),
    ).toBe("failed");
    expect(
      samplePanel({ isPending: false, isError: false, data: { ok: false, error: "not_found" } }),
    ).toBe("failed");
    expect(samplePanel({ isPending: false, isError: true })).toBe("failed");
    expect(samplePanel({ isPending: true, isError: false })).toBe("loading");
    expect(samplePanel({ isPending: false, isError: false, data: { ok: true } })).toBe("ready");
  });
});
