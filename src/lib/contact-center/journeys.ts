/**
 * الرحلات: مرآة cc_journey_check وحالات الالتحاق في
 * supabase/migrations/20261226102000_contact_center_journeys.sql.
 * القاعدة هي الحَكَم؛ هذا الملف يُظهر للمؤلف ما ستردّه قبل الحفظ.
 * Journeys: mirror of the SQL checks; the database decides.
 */

/** الأحداث التي يبدأ بها المدير رحلة. رحلات النظام (guest_support_paid، child_exit) لا تُكتب. */
export const AUTHOR_TRIGGERS = ["office_report_published"] as const;
export type AuthorTrigger = (typeof AUTHOR_TRIGGERS)[number];

/** مفاتيح رحلات النظام: سلوكها في مساراتها المسمّاة ولا يحرّرها مدير. */
export const SYSTEM_JOURNEYS = ["guest_reminders", "exit_followup"] as const;

export const MAX_STEPS = 5;
export const MAX_WAIT_HOURS = 2160;

export type JourneyStep = { key: string; wait_hours: number; template_key: string | null };

export type JourneyDraft = {
  key: string;
  trigger: AuthorTrigger;
  nameAr: string;
  nameEn: string;
  steps: readonly JourneyStep[];
};

export const JOURNEY_ERRORS = [
  "forbidden",
  "bad_key",
  "system_journey",
  "bad_trigger",
  "bad_text",
  "bad_steps",
  "template_not_approved",
  "template_purpose",
  "template_vars",
  "not_found",
  "bad_state",
  "four_eyes",
  "stale",
  "ethics_ack_required",
  "note_required",
  "failed",
] as const;
export type JourneyError = (typeof JOURNEY_ERRORS)[number];
export const journeyError = (e: string): JourneyError =>
  (JOURNEY_ERRORS as readonly string[]).includes(e) ? (e as JourneyError) : "failed";

const KEY_RE = /^[a-z][a-z0-9_]{2,40}$/;
const STEP_RE = /^[a-z][a-z0-9_]{1,40}$/;
const len = (s: string) => s.trim().length;

/** الترتيب نفسه في cc_journey_check. يرجع null إن صحّ. */
export function checkJourney(d: JourneyDraft): JourneyError | null {
  if (!KEY_RE.test(d.key)) return "bad_key";
  if ((SYSTEM_JOURNEYS as readonly string[]).includes(d.key)) return "system_journey";
  if (!(AUTHOR_TRIGGERS as readonly string[]).includes(d.trigger)) return "bad_trigger";
  if (len(d.nameAr) < 2 || len(d.nameAr) > 120 || len(d.nameEn) < 2 || len(d.nameEn) > 120)
    return "bad_text";
  if (d.steps.length < 1 || d.steps.length > MAX_STEPS) return "bad_steps";
  if (new Set(d.steps.map((s) => s.key)).size !== d.steps.length) return "bad_steps";
  for (const s of d.steps) {
    if (
      !STEP_RE.test(s.key) ||
      !Number.isInteger(s.wait_hours) ||
      s.wait_hours < 0 ||
      s.wait_hours > MAX_WAIT_HOURS ||
      !KEY_RE.test(s.template_key ?? "")
    )
      return "bad_steps";
  }
  return null;
}

/** موعد كل خطوة بالساعات من الالتحاق: الأولى من الالتحاق، وما بعدها من السابقة. */
export function stepOffsets(steps: readonly Pick<JourneyStep, "wait_hours">[]): number[] {
  let at = 0;
  return steps.map((s) => (at += s.wait_hours));
}

export type JourneyRow = {
  id: string;
  key: string;
  version: number;
  trigger: string;
  purpose: string;
  system: boolean;
  name_ar: string;
  name_en: string;
  status: "draft" | "in_review" | "approved" | "void";
  content_hash: string;
  review_note: string | null;
  approved_at: string | null;
  voided_at: string | null;
  updated_at: string;
  i_edited: boolean;
  steps: (JourneyStep & { note: string | null })[];
  counts: { active: number; completed: number; exited: number };
};
