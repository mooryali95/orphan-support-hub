/**
 * الحملات: مرآة cc_campaign_check وcc_quiet_at وcc_campaign_breach في
 * supabase/migrations/20261225103000_contact_center_campaigns.sql. القاعدة هي الحَكَم؛
 * هذا الملف يُظهر للمدير ما ستردّه قبل الحفظ.
 * Campaigns: client mirror of the SQL rules; the database decides.
 */

export const CAMPAIGN_PURPOSES = ["impact", "fundraising", "survey", "partner"] as const;
export type CampaignPurpose = (typeof CAMPAIGN_PURPOSES)[number];

export const CAMPAIGN_STATUSES = [
  "draft",
  "in_review",
  "approved",
  "running",
  "paused",
  "completed",
  "cancelled",
] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const CAMPAIGN_ERRORS = [
  "forbidden",
  "not_found",
  "bad_state",
  "bad_snapshot",
  "bad_schedule",
  "bad_purpose",
  "bad_config",
  "purpose_mismatch",
  "template_not_approved",
  "unsupported_var",
  "four_eyes",
  "stale",
  "note_required",
  "failed",
] as const;
export type CampaignError = (typeof CAMPAIGN_ERRORS)[number];
export const campaignError = (e: string): CampaignError =>
  (CAMPAIGN_ERRORS as readonly string[]).includes(e) ? (e as CampaignError) : "failed";

/** حدود الإعداد كما في قيود cc_campaigns. */
export const LIMITS = {
  holdout: [0, 50],
  batchSize: [1, 2000],
  batchMinutes: [5, 1440],
  complaintPct: [0.01, 5],
  bouncePct: [0.01, 20],
} as const;

/** المتغير الوحيد الذي تعرضه الحملة: اسم البلد. */
export const CAMPAIGN_VARS = ["countryName"] as const;

export type CampaignDraft = {
  nameAr: string;
  nameEn: string;
  snapshotId: string;
  templateId: string;
  holdoutPct: number;
  batchSize: number;
  batchMinutes: number;
  complaintPct: number;
  bouncePct: number;
  startsAt: string;
};

const within = (v: number, [lo, hi]: readonly [number, number]) =>
  Number.isFinite(v) && v >= lo && v <= hi;

/**
 * الفحص المحلي قبل الحفظ. يرجع null إن صحّ. purpose هو غرض اللقطة، وtemplate القالب المختار.
 */
export function checkCampaign(
  d: CampaignDraft,
  ctx: {
    snapshotPurpose: string | null;
    template: { purpose: string; vars?: readonly string[] } | null;
    now?: Date;
  },
): CampaignError | null {
  if (!ctx.snapshotPurpose) return "bad_snapshot";
  const start = Date.parse(d.startsAt);
  const now = (ctx.now ?? new Date()).getTime();
  if (!Number.isFinite(start) || start < now - 5 * 60_000) return "bad_schedule";
  if (!(CAMPAIGN_PURPOSES as readonly string[]).includes(ctx.snapshotPurpose)) return "bad_purpose";
  if (!ctx.template) return "template_not_approved";
  if (ctx.template.purpose !== ctx.snapshotPurpose) return "purpose_mismatch";
  if ((ctx.template.vars ?? []).some((v) => !(CAMPAIGN_VARS as readonly string[]).includes(v)))
    return "unsupported_var";
  const name = d.nameAr.trim().length;
  const en = d.nameEn.trim().length;
  if (
    name < 2 ||
    name > 120 ||
    (en > 0 && (en < 2 || en > 120)) ||
    !Number.isInteger(d.holdoutPct) ||
    !within(d.holdoutPct, LIMITS.holdout) ||
    !Number.isInteger(d.batchSize) ||
    !within(d.batchSize, LIMITS.batchSize) ||
    !Number.isInteger(d.batchMinutes) ||
    !within(d.batchMinutes, LIMITS.batchMinutes) ||
    !within(d.complaintPct, LIMITS.complaintPct) ||
    !within(d.bouncePct, LIMITS.bouncePct)
  )
    return "bad_config";
  return null;
}

/** حجم المجموعة الضابطة كما يحسبه cc_campaign_build. */
export const holdoutSize = (members: number, pct: number) => Math.floor((members * pct) / 100);

/**
 * مناطق البلدان متعددة التوقيت كما في cc_country_zones؛ غير المذكور منطقة واحدة يُعرف بها
 * البلد، وغير المعروف يُعامل بتوقيت الرياض.
 */
export const DEFAULT_ZONE = "Asia/Riyadh";

function hourIn(zone: string, at: Date): number {
  const h = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(at);
  return Number(h);
}

/** وقت الهدوء: صحيح إن كانت أيّ منطقة بين 21:00 و08:00 محلياً. */
export function quietAt(zones: readonly string[] | null | undefined, at: Date): boolean {
  const list = zones && zones.length > 0 ? zones : [DEFAULT_ZONE];
  return list.some((z) => {
    const h = hourIn(z, at);
    return h >= 21 || h < 8;
  });
}

/** حدّ السمعة: المقام لا يقلّ عن ١٠٠، وما أُقرّ عند الاستئناف لا يُعدّ. */
export function campaignBreach(x: {
  enqueued: number;
  complaints: number;
  hardBounces: number;
  ackComplaints?: number;
  ackBounces?: number;
  complaintPct: number;
  bouncePct: number;
}): "complaints" | "hard_bounces" | null {
  const den = Math.max(x.enqueued, 100);
  if (((x.complaints - (x.ackComplaints ?? 0)) * 100) / den > x.complaintPct) return "complaints";
  if (((x.hardBounces - (x.ackBounces ?? 0)) * 100) / den > x.bouncePct) return "hard_bounces";
  return null;
}

export type CampaignCounts = {
  total: number;
  holdout: number;
  queued: number;
  enqueued: number;
  skipped: number;
  cancelled: number;
  sent: number;
  failed: number;
  complaints: number;
  hard_bounces: number;
  skip_reasons: Record<string, number>;
};

export type CampaignRow = {
  id: string;
  name_ar: string;
  name_en: string | null;
  status: CampaignStatus;
  purpose: CampaignPurpose;
  segment_id: string;
  segment_name: string;
  snapshot_id: string;
  snapshot_version: number;
  snapshot_count: number;
  template_id: string;
  template_key: string;
  template_version: number;
  template_status: string;
  holdout_pct: number;
  batch_size: number;
  batch_minutes: number;
  complaint_limit_pct: number;
  bounce_limit_pct: number;
  starts_at: string;
  config_hash: string;
  review_note: string | null;
  paused_reason: string | null;
  auto_paused: boolean;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string;
  mine: boolean;
  counts: CampaignCounts;
};

export type CampaignOptions = {
  snapshots: Array<{
    snapshot_id: string;
    segment_id: string;
    segment_name: string;
    version: number;
    purpose: CampaignPurpose;
    count: number;
    frozen_at: string;
  }>;
  templates: Array<{
    id: string;
    key: string;
    version: number;
    purpose: CampaignPurpose;
    min_level: string;
  }>;
};

export type CampaignPreview = {
  subject_ar: string;
  body_ar: string;
  subject_en: string;
  body_en: string;
  sample_country: string | null;
  members: number;
  holdout: number;
  check: string | null;
  gate_now: Record<string, number>;
  quiet_now: string[];
};

/** ما يجوز للمستخدم من أفعال على الحملة، كما تفرضه القاعدة. */
export function campaignActions(c: Pick<CampaignRow, "status" | "mine">) {
  return {
    edit: c.status === "draft" || c.status === "in_review" || c.status === "approved",
    submit: c.status === "draft",
    approve: c.status === "in_review" && !c.mine,
    return: c.status === "in_review",
    pause: c.status === "approved" || c.status === "running",
    resume: c.status === "paused" && !c.mine,
    cancel: c.status !== "completed" && c.status !== "cancelled",
  };
}
