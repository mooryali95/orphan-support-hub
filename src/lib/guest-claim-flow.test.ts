import { describe, expect, it } from "vitest";
import {
  beginClaimSend,
  classifyOtpError,
  verifyClaimCode,
  type ClaimFlowDeps,
  type OtpError,
} from "./guest-claim-flow";

const HASH = "a".repeat(64);
const SESSION = { access_token: "at", refresh_token: "rt" };

function deps(
  replies: Record<string, unknown>,
  otp: { verifyOk?: boolean; verifyError?: OtpError; sendError?: string } = {},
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
      return { error: otp.sendError ?? null };
    },
    verifyOtp: async () =>
      otp.verifyOk
        ? { session: SESSION, userId: "u-1", error: null }
        : {
            session: null,
            userId: null,
            error: otp.verifyError ?? {
              code: "otp_expired",
              status: 403,
              message: "Token has expired or is invalid",
            },
          },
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

describe("فشل الإرسال لدى المزوّد", () => {
  it("يردّ الحصّة المحجوزة فلا يُحسب على الحدّ", async () => {
    const d = deps(
      { guest_claim_begin: { code: "ok", email: "a@x.test", email_hint: "h", send_id: "s-1" } },
      { sendError: "smtp down" },
    );
    expect(await beginClaimSend(d, HASH)).toEqual({ ok: false, code: "send_failed" });
    expect(d.calls).toEqual(["guest_claim_begin", "guest_claim_send_failed"]);
  });

  it("الإرسال الناجح لا يردّ شيئاً", async () => {
    const d = deps({
      guest_claim_begin: { code: "ok", email: "a@x.test", email_hint: "h", send_id: "s-1" },
    });
    await beginClaimSend(d, HASH);
    expect(d.calls).toEqual(["guest_claim_begin"]);
  });
});

describe("تصنيف خطأ التحقّق", () => {
  it("الخاطئ والمنتهي وحدهما يُحسبان", () => {
    expect(classifyOtpError({ code: "otp_expired", status: 403, message: "x" })).toBe("bad_code");
    expect(classifyOtpError({ status: 403, message: "Token has expired or is invalid" })).toBe(
      "bad_code",
    );
    expect(
      classifyOtpError({ code: "over_request_rate_limit", status: 429, message: "rate" }),
    ).toBe("unavailable");
    expect(classifyOtpError({ status: 0, message: "fetch failed" })).toBe("unavailable");
    expect(classifyOtpError({ status: 502, message: "Bad gateway" })).toBe("unavailable");
    expect(classifyOtpError({ code: "unexpected_failure", status: 400, message: "?" })).toBe(
      "unavailable",
    );
  });
});

describe("التحقّق من رمز الدخول", () => {
  it("حدّ معدّل المزوّد وعطل الشبكة لا يُحسبان على رمز المطالبة", async () => {
    for (const verifyError of [
      { code: "over_request_rate_limit", status: 429, message: "rate limit" },
      { status: 0, message: "Failed to fetch" },
      { status: 503, message: "upstream" },
    ]) {
      const d = deps({ guest_claim_target: { code: "ok", email: "a@x.test" } }, { verifyError });
      expect(await verifyClaimCode(d, HASH, "123456")).toEqual({
        ok: false,
        code: "verify_unavailable",
      });
      expect(d.calls).not.toContain("guest_claim_bad_code");
    }
  });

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
