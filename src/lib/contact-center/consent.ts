// مركز التواصل: أغراض الموافقة وأسباب الإيقاف، مطابقةٌ لـ
// supabase/migrations/20261223102000_contact_center_consent.sql (cc_purposes وقيود CHECK)،
// ويثبّت ذلك consent.test.ts.

export const PURPOSES = [
  { key: "transactional", legalMandatory: true, basis: "legal_obligation" },
  { key: "service", legalMandatory: false, basis: "contract" },
  { key: "impact", legalMandatory: false, basis: "legitimate_interest" },
  { key: "fundraising", legalMandatory: false, basis: "consent" },
  { key: "survey", legalMandatory: false, basis: "consent" },
  { key: "partner", legalMandatory: false, basis: "consent" },
] as const;
export type Purpose = (typeof PURPOSES)[number]["key"];

export const SUPPRESSION_REASONS = [
  "optout_all",
  "hard_bounce",
  "complaint",
  "erasure",
  "legal",
  "deceased",
] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];
export const SUPPRESSION_SCOPES = ["all", "marketing"] as const;

export type ConsentState = {
  purpose: Purpose;
  legal_mandatory: boolean;
  granted: boolean;
  action: "grant" | "withdraw" | "confirm" | null;
};

/** كما في cc_consent_state: الإلزامي ممنوح دائماً، وأساس العقد والمصلحة المشروعة ممنوحان ما لم يُسحبا، والموافقة لا تُفترض. */
export function isGranted(purpose: Purpose, last: ConsentState["action"]): boolean {
  const p = PURPOSES.find((x) => x.key === purpose);
  if (!p) return false;
  if (p.legalMandatory) return true;
  if (last) return last !== "withdraw";
  return p.basis === "contract" || p.basis === "legitimate_interest";
}

/** هل يمنع الإيقاف هذا الغرض؟ النطاق all يمنع كل شيء غير الإلزامي، وmarketing يمنع ما يحتاج موافقة أو مصلحة مشروعة. */
export function blockedBySuppression(
  purpose: Purpose,
  scopes: ReadonlyArray<(typeof SUPPRESSION_SCOPES)[number]>,
): boolean {
  const p = PURPOSES.find((x) => x.key === purpose);
  if (!p || p.legalMandatory) return false;
  if (scopes.includes("all")) return true;
  return scopes.includes("marketing") && p.basis !== "contract";
}
