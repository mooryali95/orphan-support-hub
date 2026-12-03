/**
 * قوالب الحملات: مرآة cc_template_vars وcc_template_check في
 * supabase/migrations/20261225102000_contact_center_templates.sql.
 * القاعدة هي الحَكَم؛ هذا الملف يُظهر للمؤلف ما ستردّه قبل الحفظ، ويمرّ بـ renderFor
 * حتى يبقى منطق مستويات الإفصاح واحداً.
 * Campaign templates: mirror of the SQL checks; the database decides.
 */

import { checkTone, type ToneFlag } from "@/lib/comms/tone";
import { VisibilityDenied, levelAllows, renderFor, type Level } from "@/lib/comms/visibility";

export const TEMPLATE_PURPOSES = ["service", "impact", "fundraising", "survey", "partner"] as const;
export type TemplatePurpose = (typeof TEMPLATE_PURPOSES)[number];

/** المستويات التي يجوز أن يُكتب لها قالب حملة (staff ليس جمهور حملة). */
export const TEMPLATE_LEVELS = [
  "anonymous",
  "guest_unclaimed",
  "partner",
  "member",
  "authorized_sponsor",
] as const satisfies readonly Level[];

/** يطابق صفوف cc_template_vars. */
export const TEMPLATE_VARS: Readonly<Record<string, { level: Level; child: boolean }>> = {
  countryName: { level: "anonymous", child: false },
  amount: { level: "guest_unclaimed", child: false },
  receiptNumber: { level: "guest_unclaimed", child: false },
  recipientName: { level: "member", child: false },
  reportLink: { level: "member", child: false },
  childName: { level: "authorized_sponsor", child: true },
  childPhoto: { level: "authorized_sponsor", child: true },
  childId: { level: "authorized_sponsor", child: true },
  reportBody: { level: "authorized_sponsor", child: true },
};

export type TemplateDraft = {
  key: string;
  purpose: TemplatePurpose;
  minLevel: Level;
  vars: readonly string[];
  subjectAr: string;
  bodyAr: string;
  subjectEn: string;
  bodyEn: string;
};

export const TEMPLATE_ERRORS = [
  "forbidden",
  "bad_key",
  "bad_purpose",
  "bad_level",
  "bad_text",
  "unknown_var",
  "undeclared_var",
  "child_var_purpose",
  "level_too_low",
  "tone_flagged",
  "not_found",
  "bad_state",
  "four_eyes",
  "stale",
  "ethics_ack_required",
  "note_required",
  "failed",
] as const;
export type TemplateError = (typeof TEMPLATE_ERRORS)[number];
export const templateError = (e: string): TemplateError =>
  (TEMPLATE_ERRORS as readonly string[]).includes(e) ? (e as TemplateError) : "failed";

const VAR_RE = /\{\{\s*([A-Za-z]+)\s*\}\}/g;

/** المتغيرات المستعملة في النصوص، بلا تكرار. */
export function usedVars(...texts: readonly string[]): string[] {
  const all = texts.join(" ");
  return [...new Set([...all.matchAll(VAR_RE)].map((m) => m[1] ?? ""))];
}

const len = (s: string) => s.trim().length;

/** الترتيب نفسه في cc_template_check. يرجع null إن صحّ. */
export function checkTemplate(d: TemplateDraft): TemplateError | null {
  if (!/^[a-z][a-z0-9_]{2,40}$/.test(d.key)) return "bad_key";
  if (!(TEMPLATE_PURPOSES as readonly string[]).includes(d.purpose)) return "bad_purpose";
  if (
    !(TEMPLATE_LEVELS as readonly string[]).includes(d.minLevel) ||
    !levelAllows(d.minLevel, d.minLevel, d.purpose)
  )
    return "bad_level";
  const texts = [d.subjectAr, d.bodyAr, d.subjectEn, d.bodyEn];
  if (
    len(d.subjectAr) < 2 ||
    len(d.subjectAr) > 200 ||
    len(d.subjectEn) < 2 ||
    len(d.subjectEn) > 200 ||
    len(d.bodyAr) < 10 ||
    len(d.bodyAr) > 8000 ||
    len(d.bodyEn) < 10 ||
    len(d.bodyEn) > 8000 ||
    d.vars.length > 12
  )
    return "bad_text";
  const all = texts.join(" ");
  if ((all.match(/\{\{/g) ?? []).length !== [...all.matchAll(VAR_RE)].length) return "bad_text";
  const used = usedVars(...texts);
  if ([...d.vars, ...used].some((v) => !(v in TEMPLATE_VARS))) return "unknown_var";
  if (used.some((v) => !d.vars.includes(v))) return "undeclared_var";
  for (const v of [...d.vars].sort()) {
    const spec = TEMPLATE_VARS[v];
    if (!spec) return "unknown_var";
    if (spec.child && d.purpose !== "service" && d.purpose !== "impact") return "child_var_purpose";
    if (!levelAllows(d.minLevel, spec.level, d.purpose)) return "level_too_low";
  }
  // renderFor هو الحارس نفسه عند الإرسال: مستلم بمستوى القالب يجب أن يُعرض له بلا رفض.
  try {
    renderFor(
      {
        key: d.key,
        purpose: d.purpose,
        minLevel: d.minLevel,
        vars: d.vars,
        render: () => ({ title: d.subjectAr, body: d.bodyAr }),
      },
      d.minLevel,
      Object.fromEntries(d.vars.map((v) => [v, ""])),
    );
  } catch (e) {
    if (e instanceof VisibilityDenied) return "level_too_low";
    throw e;
  }
  return null;
}

/** فحص النبرة على النصوص الأربعة، كما يفعل الخادم عند الإرسال للاعتماد. */
export const toneOf = (d: TemplateDraft): ToneFlag[] =>
  checkTone(d.subjectAr, d.bodyAr, d.subjectEn, d.bodyEn);

/** معاينة بقيم مثال واضحة، فلا تُعرض بيانات حقيقية في المحرر. */
export function previewText(text: string): string {
  return text.replace(VAR_RE, (_, v: string) => `[${v}]`);
}

export type TemplateRow = {
  id: string;
  key: string;
  version: number;
  purpose: TemplatePurpose;
  min_level: Level;
  vars: string[];
  subject_ar: string;
  body_ar: string;
  subject_en: string;
  body_en: string;
  status: "draft" | "in_review" | "approved" | "void";
  content_hash: string;
  review_note: string | null;
  updated_at: string;
  approved_at: string | null;
  voided_at: string | null;
  editor_count: number;
  i_edited: boolean;
};
