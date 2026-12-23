/** ما تحتاجه بوّابة الإدارة لتعرف خطوتها: جلسةٌ قوية، أو رمزُ عاملٍ قائم، أو عاملٌ يُسجَّل الآن. */
export type MfaGateState =
  | { kind: "ok" }
  | { kind: "enroll"; factorId: string; qr: string; secret: string }
  | { kind: "verify"; factorId: string }
  | { kind: "error"; message: string };

type Factor = { id: string; status: string };
type Failure = { message: string } | null;
/** ما يُستعمل من `supabase.auth.mfa` وحده. */
export type MfaClient = {
  getAuthenticatorAssuranceLevel(): Promise<{
    data: { currentLevel: string | null } | null;
    error: Failure;
  }>;
  listFactors(): Promise<{ data: { all: Factor[]; totp: Factor[] } | null }>;
  unenroll(p: { factorId: string }): Promise<unknown>;
  enroll(p: { factorType: "totp"; friendlyName: string }): Promise<{
    data: { id: string; totp: { qr_code: string; secret: string } } | null;
    error: Failure;
  }>;
};

async function read(mfa: MfaClient, friendlyName: string): Promise<MfaGateState> {
  const { data: aal, error } = await mfa.getAuthenticatorAssuranceLevel();
  if (error || !aal) return { kind: "error", message: error?.message ?? "تعذّر بدء التفعيل" };
  if (aal.currentLevel === "aal2") return { kind: "ok" };

  const { data: factors } = await mfa.listFactors();
  const verified = factors?.totp.find((f) => f.status === "verified");
  if (verified) return { kind: "verify", factorId: verified.id };

  // عوامل معلّقة من محاولة سابقة لم تكتمل: تُزال كي لا يتعطّل التسجيل.
  for (const f of factors?.all ?? [])
    if (f.status !== "verified") await mfa.unenroll({ factorId: f.id });
  const { data: made, error: refused } = await mfa.enroll({ factorType: "totp", friendlyName });
  if (refused || !made) return { kind: "error", message: refused?.message ?? "تعذّر بدء التفعيل" };
  return { kind: "enroll", factorId: made.id, qr: made.totp.qr_code, secret: made.totp.secret };
}

let now: Promise<MfaGateState> | null = null;
/**
 * خطوة البوّابة الحالية. نداءٌ واحد في كلّ وقت: تُركَّب البوّابة مرّتين أحياناً، ونداءان معاً
 * يسجّلان عاملاً بالاسم نفسه فيرفض الخادم الثاني ويرى المدير «تعذّر التحقق» بدل رمز التفعيل.
 */
export function mfaGateState(mfa: MfaClient, friendlyName: string): Promise<MfaGateState> {
  now ??= read(mfa, friendlyName).finally(() => {
    now = null;
  });
  return now;
}
