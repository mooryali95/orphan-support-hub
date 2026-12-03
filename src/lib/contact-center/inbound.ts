import { createHash, randomBytes } from "node:crypto";
import { signEmailEvents, verifyEmailEvents, type VerifyResult } from "./email-events";

/**
 * البريد الوارد إلى `/api/comms/inbound` (مركز التواصل، المرحلة الثانية).
 *
 * التوقيع كأحداث البريد: HMAC SHA256 على `<timestamp>.<raw body>` بالسرّ المسمّى في
 * `INBOUND_SECRET_ENV`، في `x-kahatayn-timestamp` و`x-kahatayn-signature`. بلا سرّ يُرفض كل طلب.
 * الرد يُربط بمحادثته برمز في عنوان Reply-To (`reply+<token>@…`)، يُصكّ لكل رسالة صادرة لحظة
 * الإرسال وتُحفظ تجزئته وحدها (`cc_reply_mail_token`). المرفقات لا تُقبل: أسماؤها وحدها.
 */
export const INBOUND_SECRET_ENV = "COMMS_INBOUND_WEBHOOK_SECRET";
/** عنوان الرد الأساسي مثل `reply@inbox.example.org`؛ بلا قيمة لا يُصكّ رمز ولا يُضاف Reply-To. */
export const REPLY_ADDRESS_ENV = "COMMS_REPLY_ADDRESS";

export const MAX_BODY_CHARS = 20000;
export const MAX_ATTACHMENT_NAMES = 20;

export function signInbound(rawBody: string, timestamp: string, secret: string): string {
  return signEmailEvents(rawBody, timestamp, secret);
}

export function verifyInbound(opts: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  secret: string | null | undefined;
  nowSeconds: number;
}): VerifyResult {
  return verifyEmailEvents(opts);
}

export type InboundEmail = {
  id: string;
  from: string;
  replyToken: string | null;
  subject: string | null;
  text: string;
  attachmentNames: string[];
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_RE = /^[A-Za-z0-9_-]{20,128}$/;

/** الرمز من أول عنوان `reply+<token>@` بين المستلمين، وإلا null. */
export function replyTokenFrom(recipients: readonly string[]): string | null {
  for (const raw of recipients) {
    const addr = raw.trim().replace(/^.*<([^>]+)>\s*$/, "$1");
    const m = /^[^+@\s]+\+([^@\s]+)@[^@\s]+$/.exec(addr);
    if (m && TOKEN_RE.test(m[1]!)) return m[1]!;
  }
  return null;
}

/** عنوان Reply-To برمز: `reply@d` يصير `reply+<token>@d`؛ null لعنوان غير صالح. */
export function replyAddressFor(base: string | null | undefined, token: string): string | null {
  const b = (base ?? "").trim();
  const at = b.lastIndexOf("@");
  if (!EMAIL_RE.test(b) || b.includes("+") || !TOKEN_RE.test(token)) return null;
  return `${b.slice(0, at)}+${token}${b.slice(at)}`;
}

export function generateReplyToken(): string {
  return randomBytes(32).toString("base64url");
}

/** يطابق `cc_token_hash` في القاعدة: sha256 hex لنص الرمز. */
export function hashReplyToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** الشكل الموحّد: `{ id, from, to: string[], subject?, text?, attachments?: [{ filename }] }`. */
export function parseInbound(rawBody: string): InboundEmail | null {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    body = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const { id, from, to, subject, text, attachments } = body;
  if (typeof id !== "string" || id.length < 1 || id.length > 300) return null;
  if (typeof from !== "string") return null;
  const sender = from
    .trim()
    .replace(/^.*<([^>]+)>\s*$/, "$1")
    .trim();
  if (sender.length > 320 || !EMAIL_RE.test(sender)) return null;
  if (!Array.isArray(to) || to.length === 0 || to.length > 50) return null;
  if (!to.every((x) => typeof x === "string")) return null;
  if (subject != null && typeof subject !== "string") return null;
  if (text != null && typeof text !== "string") return null;
  const names: string[] = [];
  if (attachments != null) {
    if (!Array.isArray(attachments)) return null;
    for (const a of attachments.slice(0, MAX_ATTACHMENT_NAMES)) {
      const name = (a as { filename?: unknown } | null)?.filename;
      if (typeof name === "string" && name.trim()) names.push(name.trim().slice(0, 200));
    }
  }
  return {
    id,
    from: sender,
    replyToken: replyTokenFrom(to as string[]),
    subject: typeof subject === "string" ? subject.slice(0, 200) : null,
    text: (typeof text === "string" ? text : "").slice(0, MAX_BODY_CHARS),
    attachmentNames: names,
  };
}

/** رسائل خطأ القاعدة إلى حالة HTTP: الرمز المجهول أو المنتهي مرفوض ولا يُعاد. */
export function inboundErrorStatus(message: string): { status: number; error: string } {
  if (/expired_token/.test(message)) return { status: 410, error: "expired_token" };
  if (/unknown_token/.test(message)) return { status: 404, error: "unknown_token" };
  if (/rate_limited/.test(message)) return { status: 429, error: "rate_limited" };
  if (/bad_email|bad_input/.test(message)) return { status: 400, error: "bad_body" };
  return { status: 500, error: "failed" };
}
