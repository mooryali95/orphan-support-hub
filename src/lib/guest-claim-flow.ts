/**
 * رمز الدخول لربط دعم الضيف — المنطق وحده، بلا شبكة (تُحقن الاعتماديات).
 *
 * القرار: الخادم يرسل الرمز ويتحقّق منه ويُبقي البريد الكامل عنده، لأن تحقّق
 * المتصفّح بالعميل القياسي يحتاج البريد كاملاً فيكشفه لكلّ من وجد رابط
 * المطالبة. لكنّ الخادم لا يسلّم جلسةً إلا لحسابٍ أنشأه هذا المسار نفسه بعد
 * أوّل إرسال، مؤكَّدٍ ببريد الدفع، وداعمٍ عاديّ بلا دورٍ آخر ولا فريق دولة ولا
 * دخولٍ من الندوة ولا مصادقةٍ ثنائية (`guest_claim_session_allowed`).
 * ولبريدٍ له حسابٌ سابق لا يُرسل رمزٌ أصلاً (`guest_claim_begin` يعيد
 * `sign_in_required`): يدخل صاحبه من مسار الدخول العاديّ بقواعده (aal2 للمشرف)
 * ثم يربط بـ`claimGuestSupport`. فرمز البريد لا يصير باباً خلفياً إلى حسابٍ قائم.
 *
 * والحدود: ثلاثة إرسالاتٍ لكلّ رمزٍ في الساعة وخمسةٌ لكلّ بريدٍ في اليوم (القاعدة)،
 * وحدّ العنوان قبلها (`claim`)، وكلّ رمزٍ خاطئ محاولةٌ على رمز المطالبة: خمسٌ ثم يُقفل.
 */

export type FlowRpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

export type ClaimFlowDeps = {
  rpc: FlowRpc;
  /** يرسل رمز دخولٍ إلى البريد (Supabase OTP، ينشئ الحساب غير مؤكَّدٍ إن لم يوجد). */
  sendOtp: (email: string) => Promise<{ error: string | null }>;
  verifyOtp: (
    email: string,
    code: string,
  ) => Promise<{
    session: { access_token: string; refresh_token: string } | null;
    userId: string | null;
    error: string | null;
  }>;
  /** يُبطل جلسةً صدرت ثم رُفضت، فلا تبقى صالحةً في أيّ مكان. */
  revoke: (accessToken: string) => Promise<void>;
};

export type BeginResult =
  { ok: true; emailHint: string | null } | { ok: false; code: string; emailHint?: string | null };

export async function beginClaimSend(deps: ClaimFlowDeps, tokenHash: string): Promise<BeginResult> {
  const res = await deps.rpc("guest_claim_begin", { _token_hash: tokenHash });
  const out = (res.data ?? null) as { code?: string; email?: string; email_hint?: string } | null;
  if (res.error || !out?.code) return { ok: false, code: "invalid" };
  if (out.code !== "ok" || !out.email) {
    return {
      ok: false,
      code: out.code === "ok" ? "invalid" : out.code,
      emailHint: out.email_hint ?? null,
    };
  }
  const sent = await deps.sendOtp(out.email);
  if (sent.error) return { ok: false, code: "send_failed" };
  return { ok: true, emailHint: out.email_hint ?? null };
}

export type VerifyResult =
  | { ok: true; session: { access_token: string; refresh_token: string } }
  | { ok: false; code: string };

export async function verifyClaimCode(
  deps: ClaimFlowDeps,
  tokenHash: string,
  code: string,
): Promise<VerifyResult> {
  const target = await deps.rpc("guest_claim_target", { _token_hash: tokenHash });
  const t = (target.data ?? null) as { code?: string; email?: string } | null;
  if (target.error || !t?.code) return { ok: false, code: "invalid" };
  if (t.code !== "ok" || !t.email) return { ok: false, code: t.code === "ok" ? "invalid" : t.code };

  const verified = await deps.verifyOtp(t.email, code);
  if (verified.error || !verified.session || !verified.userId) {
    // الرمز الخاطئ يُحسب على رمز المطالبة: خمسٌ ثم يُقفل.
    const bad = await deps.rpc("guest_claim_bad_code", { _token_hash: tokenHash });
    const attempts = Number(bad.data ?? 0);
    return { ok: false, code: attempts >= 5 ? "locked" : "bad_code" };
  }

  const allowed = await deps.rpc("guest_claim_session_allowed", {
    _token_hash: tokenHash,
    _uid: verified.userId,
  });
  const verdict = allowed.error ? "invalid" : String(allowed.data ?? "invalid");
  if (verdict !== "ok") {
    await deps.revoke(verified.session.access_token);
    return { ok: false, code: verdict };
  }
  return { ok: true, session: verified.session };
}
