import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * أحداث الارتداد والشكوى من مزوّد البريد إلى `/api/comms/email-events`.
 *
 * الشكل موحّد ومستقلّ عن المزوّد: جسم JSON فيه `events`، وكل حدث له معرّف فريد ونوع
 * (`hard_bounce` أو `complaint` أو `soft_bounce`) وبريد. التوقيع HMAC SHA256 بالسرّ
 * المسمّى في `EMAIL_EVENTS_SECRET_ENV` على `<timestamp>.<raw body>`، في الترويستين
 * `x-kahatayn-timestamp` و`x-kahatayn-signature` (`sha256=<hex>`). الطلب الأقدم من
 * خمس دقائق يُرفض، وتكرار الحدث بلا أثر لأن معرّفه فريد في القاعدة (`cc_provider_event`).
 * المزوّد الذي لا يوقّع بهذا الشكل يحتاج وسيطاً صغيراً يعيد التوقيع؛ لا نقبل حدثاً بلا توقيع.
 */

export const EMAIL_EVENTS_SECRET_ENV = "COMMS_EMAIL_WEBHOOK_SECRET";

/** المزوّد مثبّت مع السرّ، لا يُقرأ من رأس الطلب، فلا يُعاد وسم حدثٍ موقَّع بمزوّد آخر. */
export const EMAIL_EVENTS_PROVIDER = "email";
export const EMAIL_EVENT_TYPES = ["hard_bounce", "complaint", "soft_bounce"] as const;
export type EmailEventType = (typeof EMAIL_EVENT_TYPES)[number];
export type EmailEvent = { id: string; type: EmailEventType; email: string };

export const MAX_SKEW_SECONDS = 300;
export const MAX_EVENTS = 100;

export function signEmailEvents(rawBody: string, timestamp: string, secret: string): string {
  return "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

export type VerifyResult =
  { ok: true } | { ok: false; reason: "no_secret" | "stale" | "bad_signature" };

export function verifyEmailEvents(opts: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  secret: string | null | undefined;
  nowSeconds: number;
}): VerifyResult {
  if (!opts.secret) return { ok: false, reason: "no_secret" };
  const ts = Number(opts.timestamp);
  if (!opts.timestamp || !/^\d{9,11}$/.test(opts.timestamp) || !Number.isFinite(ts)) {
    return { ok: false, reason: "stale" };
  }
  if (Math.abs(opts.nowSeconds - ts) > MAX_SKEW_SECONDS) return { ok: false, reason: "stale" };
  const want = Buffer.from(signEmailEvents(opts.rawBody, opts.timestamp, opts.secret), "utf8");
  const given = Buffer.from(opts.signature ?? "", "utf8");
  if (want.length !== given.length || !timingSafeEqual(want, given)) {
    return { ok: false, reason: "bad_signature" };
  }
  return { ok: true };
}

/** الأحداث الصالحة فقط؛ null حين لا يكون الجسم بالشكل المتّفق عليه. */
export function parseEmailEvents(rawBody: string): EmailEvent[] | null {
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const list = (body as { events?: unknown } | null)?.events;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_EVENTS) return null;
  const out: EmailEvent[] = [];
  for (const e of list as Record<string, unknown>[]) {
    const id = e?.["id"];
    const type = e?.["type"];
    const email = e?.["email"];
    if (
      typeof id !== "string" ||
      id.length < 1 ||
      id.length > 200 ||
      !EMAIL_EVENT_TYPES.includes(type as EmailEventType) ||
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      return null;
    }
    out.push({ id, type: type as EmailEventType, email: email.trim() });
  }
  return out;
}
