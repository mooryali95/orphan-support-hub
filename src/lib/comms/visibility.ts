// مستويات الإفصاح والعرض المغلق عند الفشل، مطابقة لـ cc_level_allows في
// supabase/migrations/20261223103000_contact_center_send_gate.sql.
// Disclosure levels and fail closed rendering; mirrors cc_level_allows.

import type { Purpose } from "@/lib/contact-center/consent";

export const LEVELS = [
  "anonymous",
  "guest_unclaimed",
  "partner",
  "member",
  "authorized_sponsor",
  "staff",
] as const;
export type Level = (typeof LEVELS)[number];

const RANK: Record<Level, number> = {
  anonymous: 0,
  guest_unclaimed: 1,
  partner: 1,
  member: 2,
  authorized_sponsor: 3,
  staff: 4,
};

export function levelAllows(recipient: Level, required: Level, purpose: Purpose): boolean {
  if (required === "authorized_sponsor" && purpose !== "service" && purpose !== "impact")
    return false;
  if (recipient === "partner") return required === "anonymous" || required === "partner";
  if (required === "partner") return recipient === "staff";
  return RANK[recipient] >= RANK[required];
}

/** متغيرات تكشف طفلاً: لا تظهر إلا لكافل مخوّل. */
export const CHILD_VARS = new Set(["childName", "childPhoto", "childId", "reportBody"]);

export type Template = {
  key: string;
  purpose: Purpose;
  minLevel: Level;
  vars: readonly string[];
  render: (vars: Record<string, string>) => { title: string; body: string };
};

export class VisibilityDenied extends Error {
  constructor(
    readonly template: string,
    readonly recipient: Level,
    readonly required: Level,
  ) {
    super(`visibility_denied: ${template} needs ${required}, recipient is ${recipient}`);
  }
}

/** مستوى القالب الفعلي: متغير طفل يرفعه إلى authorized_sponsor مهما كُتب. */
export function effectiveLevel(t: Template): Level {
  return t.vars.some((v) => CHILD_VARS.has(v)) && RANK[t.minLevel] < RANK.authorized_sponsor
    ? "authorized_sponsor"
    : t.minLevel;
}

/** يعرض القالب أو يرمي. لا عرض جزئي ولا متغير ناقص يُترك فارغاً. */
export function renderFor(
  t: Template,
  recipient: Level,
  vars: Record<string, string>,
): { title: string; body: string } {
  const required = effectiveLevel(t);
  if (!levelAllows(recipient, required, t.purpose)) {
    throw new VisibilityDenied(t.key, recipient, required);
  }
  for (const v of t.vars) {
    if (typeof vars[v] !== "string") throw new Error(`template_var_missing: ${t.key}.${v}`);
  }
  return t.render(vars);
}

/** أسباب المنع التي ترجعها comm_can_send، بالعربية أولاً ثم الإنجليزية. */
export const GATE_REASONS = {
  platform_hold: ["البريد موقوف على مستوى المنصّة", "Platform email hold"],
  unknown_purpose: ["غرض غير معروف", "Unknown purpose"],
  channel_unavailable: ["القناة غير متاحة بعد", "Channel not available yet"],
  no_contact: ["لا جهة", "No contact"],
  erased: ["جهة محذوفة بطلبها", "Contact erased"],
  visibility: ["القالب يحتاج مستوى إفصاح أعلى", "Template needs a higher disclosure level"],
  suppressed: ["العنوان موقوف (ارتداد أو شكوى أو محو)", "Address suppressed"],
  user_unsubscribed: ["العضو أوقف البريد", "Member turned email off"],
  opted_out: ["طلب الإيقاف", "Opted out"],
  consent_withdrawn: ["سحب الموافقة", "Consent withdrawn"],
  no_consent: ["لا موافقة صريحة", "No explicit consent"],
  cap_fundraising: ["بلغ سقف رسالتين لجمع التبرع في 30 يوماً", "Fundraising cap: 2 per 30 days"],
  cap_monthly: ["بلغ سقف ست رسائل في الشهر", "Monthly cap: 6 messages"],
} as const;
export type GateReason = keyof typeof GATE_REASONS;

export const FREQUENCY_CAPS = { fundraisingPer30Days: 2, nonTransactionalPerMonth: 6 } as const;
