/**
 * ملفّ الطفل الكامل بالإفصاح الديناميكيّ (20261228116000، docs/design/child-profile-access.ar.md).
 * المنع هو الأصل: لا يُعرض قسمٌ إلا لمن منحته الإدارة إيّاه (أو كافلٍ نشطٍ موسومٍ «موثوق لدى
 * الندوة» لقسمٍ مستواه trusted_sponsor). هذه الوحدة نصوصٌ وأنواعٌ فقط؛ القرار في القاعدة.
 */

export const PROFILE_SECTIONS = [
  "identity",
  "photos",
  "education",
  "health_summary",
  "activities",
  "updates",
] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

export const DISCLOSURE_LEVELS = ["closed", "grant", "trusted_sponsor"] as const;
export type DisclosureLevel = (typeof DISCLOSURE_LEVELS)[number];

/** وسم المطّلع الذي يفتح أقسام trusted_sponsor لكافله النشط. */
export const TRUSTED_TAG = "wamy_trusted";

export const SECTION_LABELS: Record<ProfileSection, string> = {
  identity: "الهوية",
  photos: "الصور",
  education: "التعليم",
  health_summary: "ملخّص صحّي",
  activities: "الأنشطة",
  updates: "التحديثات",
};

export const LEVEL_TEXT: Record<DisclosureLevel, string> = {
  closed: "مغلق: للفريق وحده ولا يُمنح",
  grant: "بمنحٍ صريح من الإدارة",
  trusted_sponsor: "بمنحٍ صريح، أو للكافل النشط الموثوق لدى الندوة",
};

export type ProfileItem = {
  id: string;
  kind?: string;
  caption?: string;
  body?: string;
  date?: string;
  at?: string | null;
  url?: string | null;
  poster_url?: string | null;
};

export type ProfileIdentity = {
  name: string;
  gender: string | null;
  birth_date: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
};

export type ChildProfile = {
  id: string;
  code: string;
  granted: ProfileSection[];
  requestable: ProfileSection[];
  sections: {
    identity?: ProfileIdentity;
    photos?: { items: ProfileItem[] };
    education?: { stage: string | null; items: ProfileItem[] };
    health_summary?: { items: ProfileItem[] };
    activities?: { items: ProfileItem[] };
    updates?: { items: ProfileItem[] };
  };
  requests: {
    id: string;
    section: ProfileSection;
    status: "pending" | "approved" | "rejected";
    at: string;
    decided_at: string | null;
  }[];
};

export type ProfileGrantRow = {
  id: string;
  orphan_id: string;
  code: string;
  section: ProfileSection;
  viewer: string | null;
  viewer_tags: string[];
  tags: string[];
  request_id: string | null;
  reason: string;
  granted_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  active: boolean;
};

export type ProfileRequestRow = {
  id: string;
  orphan_id: string;
  code: string;
  section: ProfileSection;
  requester: string | null;
  requester_tags: string[];
  reason: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  decided_at: string | null;
  decision_note: string | null;
};

export type ProfileAdminState = {
  sections: { section: ProfileSection; level: DisclosureLevel }[];
  grants: ProfileGrantRow[];
  requests: ProfileRequestRow[];
};

const CODE_TEXT: Record<string, string> = {
  not_found: "غير متاح.",
  reason_required: "اكتب سبباً واضحاً (عشرة أحرف على الأقل للطلب).",
  already_pending: "لديك طلبٌ ينتظر الحسم لهذا القسم.",
  already_granted: "هذا القسم متاحٌ لك بالفعل.",
  section_closed: "هذا القسم لا يُتاح خارج الفريق.",
  rate_limited: "بلغت حدّ الطلبات اليوم. حاول غداً.",
  already_decided: "حُسم هذا الطلب من قبل.",
  already_revoked: "سُحب هذا المنح من قبل.",
  expiry_past: "تاريخ الانتهاء في الماضي.",
  viewer_unknown: "لا حساب مؤكَّد بهذا البريد.",
  bad_tag: "الوسم أحرفٌ لاتينية صغيرة وأرقام وشرطة سفلية.",
  mfa_required: "هذا الإجراء يحتاج جلسةً بعاملٍ ثانٍ.",
  not_authorised: "هذا الإجراء للإدارة وحدها.",
};

export function profileErrorText(code: string | undefined): string {
  return (code && CODE_TEXT[code]) ?? "تعذّر الإجراء. حاول مرّة أخرى.";
}

/** الوسوم كما تحفظها القاعدة: صغيرة، بلا تكرار، مرتّبة، وما لا يطابق الشكل يُسقط. */
export function cleanTags(input: string): string[] {
  return [
    ...new Set(
      input
        .split(/[\s,،]+/)
        .map((t) => t.trim().toLowerCase())
        .filter((t) => /^[a-z0-9_]{2,40}$/.test(t)),
    ),
  ].sort();
}

type RawPhotos = { photos?: { items: { path?: string | null; poster_path?: string | null }[] } };

/** المسارات التي يوقّعها الخادم: صور قسم «الصور» وحده، ولا شيء إن لم يُمنح. */
export function photoPaths(sections: RawPhotos): string[] {
  const items = sections.photos?.items ?? [];
  return [...new Set(items.flatMap((i) => [i.path, i.poster_path]).filter(Boolean))] as string[];
}
