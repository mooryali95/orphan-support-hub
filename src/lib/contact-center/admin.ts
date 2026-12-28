/**
 * وظيفة «التواصل» في الإدارة: أنواع ما تعيده دوال القاعدة، وترجمة رموز رفضها. صافٍ
 * بلا شبكة، يُختبر وحده (admin.test.ts). الصلاحية والنطاق في القاعدة: الجهة في دولة
 * أخرى والمعدومة تعطيان `not_found` نفسه، فلا تميّز الواجهة بينهما أيضاً.
 */

export type ContactCard = {
  id: string;
  kind: "member" | "guest" | "lead" | "partner" | "past_donor";
  lifecycle: string;
  country: string | null;
  payer_country: string | null;
  locale: "ar" | "en";
  email_masked: string | null;
  /** صفوفٌ أخرى بالعنوان نفسه يراها القارئ (كتب من النموذج ثم فتح حساباً). لا تُدمج وحدها. */
  same_address?: string[];
  created_at: string;
  links: Record<string, number>;
};

export type TimelineItem =
  | {
      type: "message";
      at: string;
      purpose: string | null;
      channel: string | null;
      kind: string;
      state: string;
      reason: string | null;
      title: string | null;
    }
  | {
      type: "payment";
      at: string;
      source: "guest" | "pledge";
      amount: number;
      currency: string;
      status: string;
      refunded_amount?: number;
      country?: string;
      receipt_no?: string | null;
    }
  | { type: "claim"; at: string; receipt_no: string | null; country: string }
  | {
      type: "consent";
      at: string;
      purpose: string;
      channel: string;
      action: string;
      source: string;
    }
  | { type: "note"; at: string; body: string; mine: boolean };

export type Timeline = { contact: ContactCard; items: TimelineItem[] };

export type ServiceTemplate = {
  key: string;
  title_ar: string;
  title_en: string;
  body_ar: string;
  body_en: string;
};

export type ReplyResult = {
  id: string;
  state: "pending" | "skipped" | "duplicate";
  reason: string | null;
};

export type EmailAuthRow = {
  record: "spf" | "dkim" | "dmarc";
  domain: string;
  state: "confirmed" | "revoked";
  note: string;
  at: string;
  mine: boolean;
};

export const REVEAL_DAILY_CAP = 10;
export const REPLY_DAILY_CAP = 3;

/** رموز الرفض المفهومة؛ ما عداها «تعذّر». */
export const ERROR_CODES = [
  "not_found",
  "forbidden",
  "bad_email",
  "bad_note",
  "bad_template",
  "bad_reason",
  "bad_input",
  "reply_cap",
  "reveal_cap",
  "no_address",
  "cc_no_address",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number] | "failed";

export const errorCode = (e: string): ErrorCode =>
  (ERROR_CODES as readonly string[]).includes(e) ? (e as ErrorCode) : "failed";

/** البحث: بريد كامل يطابق بالهاش في القاعدة، بلا محارف بدل؛ أو بلد بحرفين؛ أو كلاهما. */
export function normalizeSearch(input: { email?: string; country?: string }): {
  email: string | null;
  country: string | null;
  invalid: boolean;
} {
  const email = input.email?.trim() || null;
  const country = input.country?.trim().toUpperCase() || null;
  const badEmail =
    email !== null && (!/^[^\s@%*]+@[^\s@%*]+\.[^\s@%*]+$/.test(email) || email.length > 254);
  const badCountry = country !== null && !/^[A-Z]{2}$/.test(country);
  return {
    email,
    country,
    invalid: badEmail || badCountry || (email === null && country === null),
  };
}

/** وصف الرد بعد البوابة: «في الطابور» أو «لم يُرسل» مع السبب كما قالته البوابة. */
export function replyOutcome(r: ReplyResult): { queued: boolean; reason: string | null } {
  return {
    queued: r.state === "pending",
    reason: r.state === "pending" ? null : (r.reason ?? r.state),
  };
}
