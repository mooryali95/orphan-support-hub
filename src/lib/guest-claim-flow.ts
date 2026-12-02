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
 * والإرسال يُحجز قبل المزوّد ويُردّ إن فشل (`guest_claim_send_failed`)، ولا يُحسب على
 * رمز المطالبة إلا رمز دخولٍ خاطئ أو منتهٍ؛ حدّ معدّل المزوّد وأخطاء الشبكة لا تُقفل شيئاً.
 */

/** خطأ التحقّق كما يعيده Supabase Auth (AuthApiError أو خطأ الشبكة). */
export type OtpError = { code?: string | undefined; status?: number | undefined; message: string };

/** رموز Supabase التي تعني أن الرمز المُدخل نفسه خاطئ أو منتهٍ. */
const BAD_CODE_CODES = new Set(["otp_expired", "invalid_credentials", "invalid_otp"]);

/**
 * `bad_code`: الرمز خاطئ أو منتهٍ فيُحسب محاولة. `unavailable`: حدّ معدّل المزوّد،
 * أو خطأ شبكة أو خادم، أو ما لا نعرفه — لا يُحسب، فلا يُقفل الرابطَ عطلٌ عند غيرنا.
 */
export function classifyOtpError(error: OtpError): "bad_code" | "unavailable" {
  const status = error.status ?? 0;
  if (status === 429 || status === 0 || status >= 500) return "unavailable";
  if (error.code && BAD_CODE_CODES.has(error.code)) return "bad_code";
  if (!error.code && (status === 401 || status === 403) && /expired|invalid/i.test(error.message)) {
    return "bad_code";
  }
  return "unavailable";
}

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
    error: OtpError | null;
  }>;
  /** يُبطل جلسةً صدرت ثم رُفضت، فلا تبقى صالحةً في أيّ مكان. */
  revoke: (accessToken: string) => Promise<void>;
};

export type BeginResult =
  { ok: true; emailHint: string | null } | { ok: false; code: string; emailHint?: string | null };

export async function beginClaimSend(deps: ClaimFlowDeps, tokenHash: string): Promise<BeginResult> {
  const res = await deps.rpc("guest_claim_begin", { _token_hash: tokenHash });
  const out = (res.data ?? null) as {
    code?: string;
    email?: string;
    email_hint?: string;
    send_id?: string;
  } | null;
  if (res.error || !out?.code) return { ok: false, code: "invalid" };
  if (out.code !== "ok" || !out.email) {
    return {
      ok: false,
      code: out.code === "ok" ? "invalid" : out.code,
      emailHint: out.email_hint ?? null,
    };
  }
  const sent = await deps.sendOtp(out.email);
  if (sent.error) {
    // الحصّة لا تُحسب على إرسالٍ لم يصل إلى المزوّد.
    if (out.send_id) {
      await deps.rpc("guest_claim_send_failed", { _token_hash: tokenHash, _send: out.send_id });
    }
    return { ok: false, code: "send_failed" };
  }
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
    // حدّ معدّل المزوّد أو عطل الشبكة لا يُحسب محاولةً: الرمز لم يُفحص أصلاً.
    if (!verified.error || classifyOtpError(verified.error) !== "bad_code") {
      return { ok: false, code: "verify_unavailable" };
    }
    // الرمز الخاطئ أو المنتهي يُحسب على رمز المطالبة: خمسٌ ثم يُقفل.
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

/**
 * الربط ببريدٍ مختلف (`docs/design/claim-different-email.ar.md`): رمز المطالبة،
 * ورمزٌ من ستّة أرقام إلى بريد الدفع، وحسابٌ داخلٌ بالطريق العاديّ، ثم موافقة.
 * الخادم يبدأ الإثبات بمفتاح الخدمة لحسابٍ تحقّق من جلسته، ويرسل الرمز رسالةَ
 * معاملات (لا رمز دخول، لا حساب ولا جلسة). والربط نفسه بجلسة المستخدم.
 */
export type CrossDeps = {
  /** مفتاح الخدمة: `guest_claim_proof_begin` و`guest_claim_proof_send_failed`. */
  rpc: FlowRpc;
  sendCode: (email: string, pin: string, proofId: string) => Promise<{ error: string | null }>;
};

export type CrossBeginResult =
  { ok: true; emailHint: string | null; accountHint: string | null } | { ok: false; code: string };

export async function beginCrossProof(
  deps: CrossDeps,
  tokenHash: string,
  userId: string,
): Promise<CrossBeginResult> {
  const res = await deps.rpc("guest_claim_proof_begin", { _token_hash: tokenHash, _uid: userId });
  const out = (res.data ?? null) as {
    code?: string;
    email?: string;
    pin?: string;
    proof_id?: string;
    email_hint?: string;
    account_hint?: string;
  } | null;
  if (res.error || !out?.code) return { ok: false, code: "invalid" };
  if (out.code !== "ok") return { ok: false, code: out.code };
  if (!out.email || !out.pin || !out.proof_id) return { ok: false, code: "invalid" };
  const sent = await deps.sendCode(out.email, out.pin, out.proof_id);
  if (sent.error) {
    // الحصّة (حدّ الإرسال وحدّ الحساب) لا تُحسب على رسالةٍ لم تُرسل.
    await deps.rpc("guest_claim_proof_send_failed", { _proof: out.proof_id });
    return { ok: false, code: "send_failed" };
  }
  return { ok: true, emailHint: out.email_hint ?? null, accountHint: out.account_hint ?? null };
}

export type CrossClaimResult =
  { ok: true; code: string; receiptNo: string | null } | { ok: false; code: string };

/** `userRpc` بجلسة المستخدم: القاعدة تتحقّق من الرمز والإثبات والموافقة والدور معاً. */
export async function confirmCrossClaim(
  userRpc: FlowRpc,
  tokenHash: string,
  code: string,
  consent: boolean,
): Promise<CrossClaimResult> {
  if (!consent) return { ok: false, code: "consent_required" };
  if (!/^[0-9]{6}$/.test(code)) return { ok: false, code: "bad_format" };
  const res = await userRpc("claim_guest_support_cross", {
    _token_hash: tokenHash,
    _code: code,
    _consent: true,
  });
  const out = (res.data ?? null) as { ok?: boolean; code?: string; receipt_no?: string } | null;
  if (res.error || !out?.code) return { ok: false, code: "failed" };
  if (!out.ok) return { ok: false, code: out.code };
  return { ok: true, code: out.code, receiptNo: out.receipt_no ?? null };
}
