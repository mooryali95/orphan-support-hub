import { describe, expect, it } from "vitest";
import { beginClaimSend, verifyClaimCode, type ClaimFlowDeps } from "./guest-claim-flow";

const HASH = "a".repeat(64);
const SESSION = { access_token: "at", refresh_token: "rt" };

function deps(
  replies: Record<string, unknown>,
  otp: { verifyOk?: boolean } = {},
): ClaimFlowDeps & { calls: string[]; sent: string[]; revoked: string[] } {
  const calls: string[] = [];
  const sent: string[] = [];
  const revoked: string[] = [];
  return {
    calls,
    sent,
    revoked,
    rpc: async (fn) => {
      calls.push(fn);
      return { data: replies[fn] ?? null, error: null };
    },
    sendOtp: async (email) => {
      sent.push(email);
      return { error: null };
    },
    verifyOtp: async () =>
      otp.verifyOk
        ? { session: SESSION, userId: "u-1", error: null }
        : { session: null, userId: null, error: "Token has expired or is invalid" },
    revoke: async (token) => {
      revoked.push(token);
    },
  };
}

describe("إرسال رمز الدخول لربط دعم الضيف", () => {
  it("لا يرسل رمزاً لبريدٍ له حسابٌ سابق، ويطلب الدخول العاديّ", async () => {
    const d = deps({ guest_claim_begin: { code: "sign_in_required", email_hint: "a•••@x.test" } });
    const res = await beginClaimSend(d, HASH);
    expect(res).toEqual({ ok: false, code: "sign_in_required", emailHint: "a•••@x.test" });
    expect(d.sent).toEqual([]);
  });

  it("حدّ الإرسال في القاعدة يوقف الإرسال", async () => {
    const d = deps({ guest_claim_begin: { code: "rate_limited" } });
    expect(await beginClaimSend(d, HASH)).toMatchObject({ ok: false, code: "rate_limited" });
    expect(d.sent).toEqual([]);
  });

  it("يرسل إلى بريد الدفع ولا يعيده إلى المتصفّح", async () => {
    const d = deps({
      guest_claim_begin: { code: "ok", email: "a@x.test", email_hint: "a•••@x.test" },
    });
    const res = await beginClaimSend(d, HASH);
    expect(res).toEqual({ ok: true, emailHint: "a•••@x.test" });
    expect(JSON.stringify(res)).not.toContain("a@x.test");
    expect(d.sent).toEqual(["a@x.test"]);
  });
});

describe("التحقّق من رمز الدخول", () => {
  it("الرمز الخاطئ يُحسب محاولةً، والخامس يُقفل", async () => {
    const d = deps({
      guest_claim_target: { code: "ok", email: "a@x.test" },
      guest_claim_bad_code: 2,
    });
    expect(await verifyClaimCode(d, HASH, "123456")).toEqual({ ok: false, code: "bad_code" });
    expect(d.calls).toContain("guest_claim_bad_code");
    const locked = deps({
      guest_claim_target: { code: "ok", email: "a@x.test" },
      guest_claim_bad_code: 5,
    });
    expect(await verifyClaimCode(locked, HASH, "123456")).toEqual({ ok: false, code: "locked" });
  });

  it("رمزٌ مقفل لا يصل إلى التحقّق أصلاً", async () => {
    const d = deps({ guest_claim_target: { code: "locked" } }, { verifyOk: true });
    expect(await verifyClaimCode(d, HASH, "123456")).toEqual({ ok: false, code: "locked" });
    expect(d.calls).toEqual(["guest_claim_target"]);
  });

  it("لا جلسة لحسابٍ سابقٍ أو مرتفع الصلاحية: تُبطل فوراً", async () => {
    const d = deps(
      {
        guest_claim_target: { code: "ok", email: "a@x.test" },
        guest_claim_session_allowed: "sign_in_required",
      },
      { verifyOk: true },
    );
    const res = await verifyClaimCode(d, HASH, "123456");
    expect(res).toEqual({ ok: false, code: "sign_in_required" });
    expect(d.revoked).toEqual(["at"]);
  });

  it("خطأٌ في فحص الصلاحية يُغلق ولا يسلّم الجلسة", async () => {
    const d = deps({ guest_claim_target: { code: "ok", email: "a@x.test" } }, { verifyOk: true });
    d.rpc = async (fn) =>
      fn === "guest_claim_session_allowed"
        ? { data: null, error: { message: "boom" } }
        : { data: { code: "ok", email: "a@x.test" }, error: null };
    expect(await verifyClaimCode(d, HASH, "123456")).toMatchObject({ ok: false });
    expect(d.revoked).toEqual(["at"]);
  });

  it("الحساب الجديد العاديّ يتسلّم جلسته", async () => {
    const d = deps(
      { guest_claim_target: { code: "ok", email: "a@x.test" }, guest_claim_session_allowed: "ok" },
      { verifyOk: true },
    );
    expect(await verifyClaimCode(d, HASH, "123456")).toEqual({ ok: true, session: SESSION });
    expect(d.revoked).toEqual([]);
  });
});
