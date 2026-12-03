// مركز التواصل: ثوابت الهوية وتطبيع البريد، مطابقةٌ لـ
// supabase/migrations/20261223101000_contact_center_identity.sql (cc_email_hash
// وقيود CHECK)، ويثبّت ذلك identity.test.ts.

export const CONTACT_KINDS = ["member", "guest", "lead", "partner", "past_donor"] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

export const LIFECYCLES = [
  "lead",
  "guest_paid",
  "claimed",
  "active",
  "at_risk",
  "lapsed",
  "reactivated",
] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];

export const LINK_TYPES = ["user_id", "guest_support", "support_pledge"] as const;
export const MERGE_STATES = ["proposed", "approved", "rejected", "undone"] as const;

/** btrim ثم lower، كما في cc_email_hash؛ ما لا يحوي @ ليس بريداً. */
export function normalizeEmail(email: string | null | undefined): string | null {
  if (email == null) return null;
  const e = email.replace(/^ +| +$/g, "");
  return e.includes("@") ? e.toLowerCase() : null;
}

/** sha256 بالست عشري للبريد المطبّع، أو null. */
export async function emailHash(email: string | null | undefined): Promise<string | null> {
  const e = normalizeEmail(email);
  if (e == null) return null;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
