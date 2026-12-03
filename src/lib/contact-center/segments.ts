/**
 * الشرائح: مرآة كتالوج السمات وقواعد التحقق في
 * supabase/migrations/20261225101000_contact_center_segments.sql (cc_attribute_catalog، cc_rules_check).
 * القاعدة هي الحَكَم؛ هذا الملف يمنع إرسال ما ستردّه، ويعرض الأعداد المخفية بصدق.
 */

export const SEGMENT_PURPOSES = ["service", "impact", "fundraising", "survey", "partner"] as const;
export type SegmentPurpose = (typeof SEGMENT_PURPOSES)[number];

export const OPS = ["eq", "neq", "in", "gte", "lte"] as const;
export type Op = (typeof OPS)[number];

export type AttrType = "text" | "int" | "bool";
export type Level =
  "anonymous" | "guest_unclaimed" | "partner" | "member" | "authorized_sponsor" | "staff";

export type Attribute = {
  key: string;
  type: AttrType;
  ops: readonly Op[];
  values: readonly string[] | null;
  minLevel: Level;
  purposes: readonly SegmentPurpose[];
};

const ALL: readonly SegmentPurpose[] = SEGMENT_PURPOSES;
const NO_PARTNER: readonly SegmentPurpose[] = ["service", "impact", "fundraising", "survey"];

/** يطابق صفوف cc_attribute_catalog. لا سمة للطفل. */
export const ATTRIBUTES: readonly Attribute[] = [
  {
    key: "country",
    type: "text",
    ops: ["eq", "neq", "in"],
    values: null,
    minLevel: "anonymous",
    purposes: ALL,
  },
  {
    key: "payer_country",
    type: "text",
    ops: ["eq", "neq", "in"],
    values: null,
    minLevel: "anonymous",
    purposes: ALL,
  },
  {
    key: "kind",
    type: "text",
    ops: ["eq", "neq", "in"],
    values: ["member", "guest", "lead", "partner", "past_donor"],
    minLevel: "anonymous",
    purposes: ALL,
  },
  {
    key: "lifecycle",
    type: "text",
    ops: ["eq", "neq", "in"],
    values: ["lead", "guest_paid", "claimed", "active", "at_risk", "lapsed", "reactivated"],
    minLevel: "anonymous",
    purposes: NO_PARTNER,
  },
  {
    key: "locale",
    type: "text",
    ops: ["eq", "in"],
    values: ["ar", "en"],
    minLevel: "anonymous",
    purposes: ALL,
  },
  {
    key: "active_sponsorships",
    type: "int",
    ops: ["eq", "gte", "lte"],
    values: null,
    minLevel: "member",
    purposes: NO_PARTNER,
  },
  {
    key: "claimed",
    type: "bool",
    ops: ["eq"],
    values: null,
    minLevel: "anonymous",
    purposes: NO_PARTNER,
  },
  {
    key: "has_refund",
    type: "bool",
    ops: ["eq"],
    values: null,
    minLevel: "anonymous",
    purposes: ["service", "impact"],
  },
  {
    key: "days_since_gift",
    type: "int",
    ops: ["gte", "lte"],
    values: null,
    minLevel: "anonymous",
    purposes: NO_PARTNER,
  },
];

export type Condition = { attr: string; op: Op; value: string | number | boolean | string[] };
export type Rules = { match: "all" | "any"; conditions: Condition[] };

export const MAX_CONDITIONS = 12;

export const RULE_ERRORS = [
  "bad_purpose",
  "bad_rules",
  "unknown_attribute",
  "attribute_purpose",
  "bad_operator",
  "bad_value",
] as const;
export type RuleError = (typeof RULE_ERRORS)[number];

const attr = (key: string) => ATTRIBUTES.find((a) => a.key === key);

function valueOk(a: Attribute, v: unknown): boolean {
  if (a.type === "bool") return typeof v === "boolean";
  if (a.type === "int")
    return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100000;
  if (typeof v !== "string") return false;
  return a.values ? a.values.includes(v) : /^[A-Z]{2}$/.test(v);
}

/** يطابق cc_rules_check: null إن صحّت القاعدة، وإلا رمز السبب. */
export function checkRules(rules: unknown, purpose: string): RuleError | null {
  if (!(SEGMENT_PURPOSES as readonly string[]).includes(purpose)) return "bad_purpose";
  if (!rules || typeof rules !== "object" || Array.isArray(rules)) return "bad_rules";
  const r = rules as Record<string, unknown>;
  if (Object.keys(r).some((k) => k !== "match" && k !== "conditions")) return "bad_rules";
  if (r["match"] !== "all" && r["match"] !== "any") return "bad_rules";
  if (!Array.isArray(r["conditions"])) return "bad_rules";
  if (r["conditions"].length < 1 || r["conditions"].length > MAX_CONDITIONS) return "bad_rules";
  for (const c of r["conditions"] as unknown[]) {
    if (!c || typeof c !== "object" || Array.isArray(c)) return "bad_rules";
    const cond = c as Record<string, unknown>;
    if (Object.keys(cond).some((k) => !["attr", "op", "value"].includes(k))) return "bad_rules";
    const a = attr(String(cond["attr"]));
    if (!a) return "unknown_attribute";
    if (!a.purposes.includes(purpose as SegmentPurpose)) return "attribute_purpose";
    if (!a.ops.includes(cond["op"] as Op)) return "bad_operator";
    const vals = cond["op"] === "in" ? cond["value"] : [cond["value"]];
    if (!Array.isArray(vals) || vals.length < 1 || vals.length > 60) return "bad_value";
    if (!vals.every((v) => valueOk(a, v))) return "bad_value";
  }
  return null;
}

const RANK: Record<Level, number> = {
  anonymous: 0,
  guest_unclaimed: 1,
  partner: 1,
  member: 2,
  authorized_sponsor: 3,
  staff: 4,
};

/** يطابق cc_rules_min_level: أعلى مستوى إفصاح تطلبه سمات القاعدة. */
export function rulesMinLevel(rules: Rules): Level {
  let best: Level = "anonymous";
  for (const c of rules.conditions) {
    const a = attr(c.attr);
    if (a && RANK[a.minLevel] > RANK[best]) best = a.minLevel;
  }
  return best;
}

/** السمات المتاحة لغرض. */
export const attributesFor = (purpose: SegmentPurpose) =>
  ATTRIBUTES.filter((a) => a.purposes.includes(purpose));

/** خلية العدد: null تعني أنها بين ١ و٤ وأُخفيت (cc_cell). */
export type Cell = number | null;
export const cellText = (n: Cell, hidden: string) => (n === null ? hidden : String(n));

export type SegmentRow = {
  id: string;
  name_ar: string;
  name_en: string | null;
  purpose: SegmentPurpose;
  rules: Rules;
  country_scope: string[] | null;
  min_level: Level;
  version: number;
  updated_at: string;
  can_manage: boolean;
  last_snapshot: { id: string; version: number; frozen_at: string; count: Cell } | null;
};

export type SegmentPreview = {
  segment_id: string;
  version: number;
  purpose: SegmentPurpose;
  min_level: Level;
  matched: Cell;
  eligible: Cell;
  small_hidden: boolean;
  excluded: Record<string, Cell>;
  by_country: Record<string, Cell>;
  sample: { email_masked: string | null; country: string | null; kind: string }[];
};

export type FreezeResult = { snapshot_id: string; version: number; count: Cell };

export const SEGMENT_ERRORS = [
  ...RULE_ERRORS,
  "not_found",
  "forbidden",
  "bad_scope",
  "email_on_hold",
  "failed",
] as const;
export type SegmentError = (typeof SEGMENT_ERRORS)[number];
export const segmentError = (e: string): SegmentError =>
  (SEGMENT_ERRORS as readonly string[]).includes(e) ? (e as SegmentError) : "failed";

/** نطاق الدول من نص حرّ: رموز ISO بحروف كبيرة، فارغ يعني الكل (للمدير وحده). */
export function parseScope(text: string): string[] | null | "bad" {
  const parts = text
    .split(/[\s,،]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length > 60 || !parts.every((p) => /^[A-Z]{2}$/.test(p))) return "bad";
  return [...new Set(parts)];
}
