import type { FieldGroup, OfficeMode } from "@/lib/golden-record";

/**
 * الحوكمة: محاكاة الظلّ قبل التفعيل، وعارض `audit_log`. صافٍ بلا React ليُختبر وحده.
 *
 * الانتقال خطوةً خطوة: none ثم shadow ثم active، والرجوع إلى أيّ وضعٍ أدنى مسموح.
 * المحاكاة أعدادٌ فقط (`admin_country_source_preview`)، بلا قيمةٍ ولا اسم طفل.
 */

export type PreviewStep = "ok" | "unchanged" | "shadow_first";

export type PreviewGroup = {
  owner_was: string;
  owner_to: string;
  verifier_to: string | null;
  disagreements: number;
  holds: number;
  updates: number;
};

export type SourcePreview = {
  ok: true;
  from: OfficeMode;
  to: OfficeMode;
  step: PreviewStep;
  files: number;
  without_office: number;
  totals: { disagreements: number; holds: number; updates: number; children: number };
  groups: Partial<Record<FieldGroup, PreviewGroup>>;
};

const ORDER: Record<OfficeMode, number> = { none: 0, shadow: 1, active: 2 };
const MODES: readonly OfficeMode[] = ["none", "shadow", "active"];

/** الأوضاع التي يقبلها المعالج من الوضع الحالي: خطوةٌ واحدة صعوداً، وأيّ رجوع. */
export function reachableModes(current: OfficeMode): OfficeMode[] {
  return MODES.filter((m) => ORDER[m] <= ORDER[current] + 1);
}

/** هل يحتاج الانتقال تأكيداً مكتوباً: كلّ صعودٍ إلى التفعيل. */
export function needsTypedConfirm(from: OfficeMode, to: OfficeMode): boolean {
  return to === "active" && from !== "active";
}

/** المعالج لا يحفظ إلا بعد محاكاةٍ تطابق ما سيُحفظ وتقبله الخطوة. */
export function canCommit(
  preview: SourcePreview | null,
  to: OfficeMode,
  typed: string,
  country: string,
): boolean {
  if (!preview || preview.to !== to || preview.step === "shadow_first") return false;
  if (needsTypedConfirm(preview.from, to)) return typed.trim().toUpperCase() === country;
  return true;
}

/** المجموعات التي يتغيّر فيها شيء، بترتيبٍ ثابت. */
export function changedGroups(p: SourcePreview): Array<[FieldGroup, PreviewGroup]> {
  return (Object.entries(p.groups) as Array<[FieldGroup, PreviewGroup]>)
    .filter(
      ([, g]) => g.owner_was !== g.owner_to || g.disagreements > 0 || g.holds > 0 || g.updates > 0,
    )
    .sort(([a], [b]) => a.localeCompare(b));
}

/* ── عارض audit_log ─────────────────────────────────────────── */

export type AuditRow = {
  id: string;
  at: string;
  actor_id: string | null;
  actor: string | null;
  action: string;
  entity: string | null;
  entity_id: string | null;
  code: string | null;
  country: string | null;
  detail: Record<string, string | number>;
};

export type AuditPage = {
  rows: AuditRow[];
  has_more: boolean;
  facets: { actions: string[]; entities: string[] } | null;
};

export const AUDIT_DAYS = [1, 7, 30, 90] as const;
export type AuditDays = (typeof AUDIT_DAYS)[number];

export type AuditFilters = {
  action: string | null;
  entity: string | null;
  country: string | null;
  days: AuditDays | null;
};

export const NO_FILTERS: AuditFilters = { action: null, entity: null, country: null, days: null };

/** بداية المدّة من الآن، أو لا حدّ. */
export function sinceOf(days: AuditDays | null, now: number): string | null {
  return days ? new Date(now - days * 86_400_000).toISOString() : null;
}

const SLUG = /^[a-z_]{2,60}$/;
/** الفعل قد يحمل نقطة («disbursement.created»)، كما تقبله `admin_audit_log`. */
export const AUDIT_ACTION = /^[a-z_]{2,60}([.][a-z_]{2,60})?$/;

/** المرشّحات من مدخلٍ حرّ: ما لا يطابق الشكل يُسقط فلا يصل القاعدة. */
export function parseAuditFilters(raw: Record<string, unknown>): AuditFilters {
  const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
  const d = Number(s("days"));
  return {
    action: AUDIT_ACTION.test(s("action")) ? s("action") : null,
    entity: SLUG.test(s("entity")) ? s("entity") : null,
    country: /^[A-Z]{2}$/.test(s("country")) ? s("country") : null,
    days: (AUDIT_DAYS as readonly number[]).includes(d) ? (d as AuditDays) : null,
  };
}

/** تفاصيل السطر أزواجاً مقروءة؛ القائمة المسموحة تأتي من القاعدة. */
export function detailPairs(detail: AuditRow["detail"]): Array<[string, string]> {
  return Object.entries(detail)
    .filter(([, v]) => v !== null && v !== undefined && String(v) !== "")
    .map(([k, v]) => [k, String(v)] as [string, string]);
}
