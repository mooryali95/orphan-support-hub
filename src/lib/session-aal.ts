import type { RpcFailure } from "@/lib/rpc-call";

/**
 * حسمُ التغييرات الحرجة يحتاج جلسة aal2 (المدير ومشرف الدولة). القاعدة تفحصه
 * في `country_can` و`approver_needs_mfa`، والخادم يرفض قبلها فلا تُرسل
 * نداءً يعلم أنه مرفوض، وتعرض الواجهة رسالة `mfa_required` نفسها.
 */
export function sessionIsStrong(claims: unknown): boolean {
  return (
    typeof claims === "object" && claims !== null && (claims as { aal?: unknown }).aal === "aal2"
  );
}

export const MFA_REQUIRED: RpcFailure = { ok: false, missing: false, error: "mfa_required" };

/** يعيد رفض `mfa_required` لجلسةٍ دون aal2، وإلا null. */
export function approvalNeedsAal2(claims: unknown): RpcFailure | null {
  return sessionIsStrong(claims) ? null : MFA_REQUIRED;
}
