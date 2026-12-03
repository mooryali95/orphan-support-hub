/**
 * رمز المطالبة بدعم الضيف — خالصٌ (WebCrypto)، يعمل في الخادم والمتصفّح.
 *
 * ٣٢ بايتاً عشوائياً (base64url) لا يُخزَّن منها إلا sha256. الرمز بهذا
 * الطول لا يُخمَّن، فلا حاجة إلى سرٍّ خادميٍّ فوق التجزئة: تسرّب القاعدة لا
 * يعطي رمزاً، والرمز وحده لا يربط شيئاً — الربط يشترط أيضاً بريداً مؤكَّداً
 * يساوي بريد المزوّد (`claimVerdict` هنا، و`claim_guest_support` في القاعدة).
 *
 * يسافر في جزء الرابط (#t=) لا في الاستعلام: لا يبلغ خادماً ولا سجلّاً ولا
 * ترويسة Referer، ويُمسح من الشريط فور قراءته.
 */

export const CLAIM_TOKEN_BYTES = 32;
export const CLAIM_TOKEN_TTL_DAYS = 30;
/** محاولات الربط الفاشلة على الرمز الواحد قبل إقفاله (تطابق القاعدة). */
export const CLAIM_MAX_ATTEMPTS = 5;

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function generateClaimToken(): string {
  const bytes = new Uint8Array(CLAIM_TOKEN_BYTES);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

export function isClaimToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

/** ما يُخزَّن ويُطابَق: sha256 بالست عشري (64 حرفاً). */
export async function hashClaimToken(token: string): Promise<string> {
  if (!isClaimToken(token)) throw new Error("رمز مطالبة غير صالح");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** يقرأ الرمز من جزء الرابط (`#t=…`)؛ وما ليس رمزاً سليماً يُهمل. */
export function tokenFromHash(hash: string): string | null {
  const t = new URLSearchParams(hash.replace(/^#/, "")).get("t");
  return isClaimToken(t) ? t : null;
}

/** رمز رابط إيقاف التذكيرات (`#s=`)، بالصيغة نفسها لرمز المطالبة. */
export function stopTokenFromHash(hash: string): string | null {
  const s = new URLSearchParams(hash.replace(/^#/, "")).get("s");
  return isClaimToken(s) ? s : null;
}

export function normalizeEmail(email: string | null | undefined): string | null {
  const e = (email ?? "").trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null;
}

export type ClaimVerdict =
  | "ok"
  | "email_unconfirmed"
  | "email_mismatch"
  | "used"
  | "refunded"
  | "expired"
  | "locked"
  | "not_paid";

/**
 * حكم الربط كما تحكم القاعدة (claim_guest_support) — نسخةٌ خالصة يسأل بها
 * الخادم قبل أن يُصدر جلسة، فلا يُدخَل أحدٌ ليُرفض بعدها.
 */
export function claimVerdict(input: {
  token: { usedAt: string | null; expiresAt: string; attempts: number };
  support: { status: string; payerEmail: string | null };
  user: { email: string | null; emailConfirmedAt: string | null };
  now?: Date;
}): ClaimVerdict {
  const now = input.now ?? new Date();
  if (input.support.status === "refunded") return "refunded";
  if (input.token.usedAt || input.support.status === "claimed") return "used";
  if (new Date(input.token.expiresAt).getTime() <= now.getTime()) return "expired";
  if (input.token.attempts >= CLAIM_MAX_ATTEMPTS) return "locked";
  if (input.support.status !== "paid") return "not_paid";
  if (!input.user.emailConfirmedAt) return "email_unconfirmed";
  const payer = normalizeEmail(input.support.payerEmail);
  const user = normalizeEmail(input.user.email);
  if (!payer || !user || payer !== user) return "email_mismatch";
  return "ok";
}

/** a•••@gmail.com: يعرف به الداعم بريده، ولا يكشفه لمن وجد الرابط. */
export function maskEmail(email: string | null | undefined): string | null {
  const e = normalizeEmail(email);
  if (!e) return null;
  const [local, domain] = e.split("@") as [string, string];
  return `${local.slice(0, 1)}•••@${domain}`;
}

/** مفتاح الرمز في تخزين الجلسة بين بدء الدفع والعودة إلى صفحة الشكر. */
export const claimStorageKey = (guestId: string) => `kh_guest_claim:${guestId}`;
