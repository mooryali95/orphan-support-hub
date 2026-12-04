import { describe, expect, it } from "vitest";

import { approvalNeedsAal2, sessionIsStrong } from "@/lib/session-aal";

describe("الحسم يحتاج جلسة aal2", () => {
  it("aal2 وحدها قوية", () => {
    expect(sessionIsStrong({ aal: "aal2" })).toBe(true);
    expect(sessionIsStrong({ aal: "aal1" })).toBe(false);
    expect(sessionIsStrong({})).toBe(false);
    expect(sessionIsStrong(null)).toBe(false);
  });
  it("جلسةٌ ضعيفة تُرفض بـ mfa_required قبل القاعدة", () => {
    expect(approvalNeedsAal2({ aal: "aal1" })).toEqual({
      ok: false,
      missing: false,
      error: "mfa_required",
    });
    expect(approvalNeedsAal2({ aal: "aal2" })).toBeNull();
  });
});
