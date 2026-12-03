import { createHash } from "node:crypto";

/**
 * نموذج التواصل العام (`/api/comms/contact`).
 *
 * captcha بسرّ مسمّى في `CAPTCHA_SECRET_ENV` (Cloudflare Turnstile). بلا سرّ يُرفض كل طلب
 * في live؛ في وضع الاختبار (`COMMS_ENV=test`، خارج الإنتاج) يُقبل الرمز `TEST_CAPTCHA_TOKEN` وحده.
 * عنوان الشبكة لا يُحفظ: تجزئته مع ملح السرّ لحدّ المعدل فقط.
 */
export const CAPTCHA_SECRET_ENV = "COMMS_CAPTCHA_SECRET";
export const CAPTCHA_SITE_KEY_ENV = "COMMS_CAPTCHA_SITE_KEY";
export const TEST_CAPTCHA_TOKEN = "test-captcha-pass";
export const CAPTCHA_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const CONTACT_CATEGORIES = [
  "payment",
  "claim",
  "report",
  "complaint",
  "safeguarding",
  "general",
] as const;
export type ContactCategory = (typeof CONTACT_CATEGORIES)[number];

export type ContactInput = {
  email: string;
  category: ContactCategory;
  country: string | null;
  subject: string | null;
  body: string;
  locale: "ar" | "en";
  captchaToken: string;
  consentVersion: number | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseContactInput(raw: unknown): ContactInput | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const email = typeof r["email"] === "string" ? r["email"].trim() : "";
  const body = typeof r["body"] === "string" ? r["body"].trim() : "";
  const subject = typeof r["subject"] === "string" ? r["subject"].trim() : "";
  const country = typeof r["country"] === "string" ? r["country"].trim().toUpperCase() : "";
  const category = r["category"];
  const token = r["captchaToken"];
  const version = r["consentVersion"];
  if (email.length > 320 || !EMAIL_RE.test(email)) return null;
  if (body.length < 10 || body.length > 5000 || subject.length > 200) return null;
  if (country && !/^[A-Z]{2}$/.test(country)) return null;
  if (!CONTACT_CATEGORIES.includes(category as ContactCategory)) return null;
  if (typeof token !== "string" || token.length < 1 || token.length > 4096) return null;
  if (version != null && !(Number.isInteger(version) && (version as number) > 0)) return null;
  return {
    email,
    category: category as ContactCategory,
    country: country || null,
    subject: subject || null,
    body,
    locale: r["locale"] === "en" ? "en" : "ar",
    captchaToken: token,
    consentVersion: (version as number | null | undefined) ?? null,
  };
}

export type CaptchaVerdict = { ok: true } | { ok: false; reason: "no_secret" | "failed" };

export async function verifyCaptcha(opts: {
  token: string;
  secret: string | null | undefined;
  testMode: boolean;
  remoteIp: string | null;
  fetcher?: typeof fetch;
}): Promise<CaptchaVerdict> {
  if (opts.testMode && !opts.secret) {
    return opts.token === TEST_CAPTCHA_TOKEN ? { ok: true } : { ok: false, reason: "failed" };
  }
  if (!opts.secret) return { ok: false, reason: "no_secret" };
  const form = new URLSearchParams({ secret: opts.secret, response: opts.token });
  if (opts.remoteIp) form.set("remoteip", opts.remoteIp);
  try {
    const res = await (opts.fetcher ?? fetch)(CAPTCHA_VERIFY_URL, { method: "POST", body: form });
    const data = (await res.json()) as { success?: unknown };
    return data.success === true ? { ok: true } : { ok: false, reason: "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** تجزئة عنوان الشبكة بملح، فلا يُحفظ العنوان نفسه. */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`, "utf8").digest("hex");
}

export function contactErrorStatus(message: string): { status: number; error: string } {
  if (/rate_limited/.test(message)) return { status: 429, error: "rate_limited" };
  if (/bad_email|bad_input/.test(message)) return { status: 400, error: "bad_input" };
  return { status: 500, error: "failed" };
}
