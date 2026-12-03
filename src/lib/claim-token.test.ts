import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  claimVerdict,
  generateClaimToken,
  hashClaimToken,
  isClaimToken,
  maskEmail,
  tokenFromHash,
} from "./claim-token";

describe("رمز المطالبة", () => {
  it("٣٢ بايتاً عشوائياً بصيغة base64url، ولا يتكرّر", () => {
    const a = generateClaimToken();
    const b = generateClaimToken();
    expect(isClaimToken(a)).toBe(true);
    expect(a).toHaveLength(43);
    expect(a).not.toBe(b);
  });

  it("التجزئة sha256 بالست عشري، كما تخزّنها القاعدة", async () => {
    const t = generateClaimToken();
    const h = await hashClaimToken(t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(createHash("sha256").update(t).digest("hex"));
    expect(await hashClaimToken(t)).toBe(h);
  });

  it("ما ليس رمزاً لا يُجزَّأ ولا يُقرأ من الرابط", async () => {
    await expect(hashClaimToken("short")).rejects.toThrow();
    expect(tokenFromHash("#t=../../etc")).toBeNull();
    const t = generateClaimToken();
    expect(tokenFromHash(`#t=${t}`)).toBe(t);
    expect(tokenFromHash(`t=${t}&x=1`)).toBe(t);
  });

  it("البريد يُقنَّع", () => {
    expect(maskEmail(" Ali@Gmail.com ")).toBe("a•••@gmail.com");
    expect(maskEmail("not-an-email")).toBeNull();
  });
});

describe("حكم الربط", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const ok = {
    token: { usedAt: null, expiresAt: "2026-12-20T00:00:00Z", attempts: 0 },
    support: { status: "paid", payerEmail: "payer@example.test" },
    user: { email: "Payer@Example.test", emailConfirmedAt: "2026-11-30T00:00:00Z" },
    now,
  };

  it("بريدٌ مؤكَّد يساوي بريد المزوّد يربط (بلا حساسية لحالة الأحرف)", () => {
    expect(claimVerdict(ok)).toBe("ok");
  });

  it("البريد غير المطابق يُرفض", () => {
    expect(claimVerdict({ ...ok, user: { ...ok.user, email: "other@example.test" } })).toBe(
      "email_mismatch",
    );
    expect(claimVerdict({ ...ok, support: { ...ok.support, payerEmail: null } })).toBe(
      "email_mismatch",
    );
  });

  it("البريد غير المؤكَّد يُرفض", () => {
    expect(claimVerdict({ ...ok, user: { ...ok.user, emailConfirmedAt: null } })).toBe(
      "email_unconfirmed",
    );
  });

  it("المستعمل والمنتهي والمقفل وغير المدفوع تُرفض", () => {
    expect(claimVerdict({ ...ok, token: { ...ok.token, usedAt: "2026-11-30T00:00:00Z" } })).toBe(
      "used",
    );
    expect(claimVerdict({ ...ok, support: { ...ok.support, status: "claimed" } })).toBe("used");
    expect(claimVerdict({ ...ok, token: { ...ok.token, expiresAt: now.toISOString() } })).toBe(
      "expired",
    );
    expect(claimVerdict({ ...ok, token: { ...ok.token, attempts: 5 } })).toBe("locked");
    expect(claimVerdict({ ...ok, support: { ...ok.support, status: "pending_payment" } })).toBe(
      "not_paid",
    );
  });

  it("المستردّ كاملاً يقول «رُدّ» قبل أيّ حكمٍ على الرمز، كالقاعدة", () => {
    const refunded = { ...ok, support: { ...ok.support, status: "refunded" } };
    expect(claimVerdict(refunded)).toBe("refunded");
    expect(claimVerdict({ ...refunded, token: { ...ok.token, attempts: 5 } })).toBe("refunded");
    expect(
      claimVerdict({ ...refunded, token: { ...ok.token, usedAt: "2026-11-30T00:00:00Z" } }),
    ).toBe("refunded");
  });
});
