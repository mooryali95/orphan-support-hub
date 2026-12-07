/**
 * تأكيد وصول الدعم من الإدارة (بعد drizzle 0010: `confirm_disbursement_delivery`
 * للإدارة وحدها). أنواعٌ ودوالّ نقيّة يتشاركها الخادم والواجهة.
 */
export type DeliveryProof = { path: string; uploaded_at: string; url: string | null };

export type PendingDeliveryRow = {
  id: string;
  orphan_id: string;
  orphan: string;
  country: string | null;
  org: string | null;
  amount: number;
  currency: string;
  period_start: string | null;
  created_at: string;
  /** أيام منذ التحويل، وتجاوزه `delivery_overdue_days()` في القاعدة (O2). */
  days_waiting: number;
  overdue: boolean;
  proofs: DeliveryProof[];
};

/** مهلة تأكيد الوصول بالأيام؛ مرآة `delivery_overdue_days()` (مقفلةٌ باختبارها). */
export const DELIVERY_OVERDUE_DAYS = 14;

export function overdueCount(rows: Pick<PendingDeliveryRow, "overdue">[]) {
  return rows.filter((r) => r.overdue).length;
}

/** الملخّص الأسبوعي للمالك (O1): أعدادٌ فقط، بلا طفل. */
export type OwnerWeeklySummary = {
  since: string;
  new_sponsorships: number;
  awaiting_verification: number;
  pending_deliveries: number;
  overdue_deliveries: number;
  overdue_days: number;
};

export const DELIVERY_ERRORS = [
  "mfa_required",
  "delivery_denied",
  "proof_required",
  "proof_missing",
  "proof_outside_orphan",
  "failed",
] as const;
export type DeliveryError = (typeof DELIVERY_ERRORS)[number];

/** يحوّل رسالة خطأ القاعدة إلى رمزٍ تعرضه الواجهة؛ ما لا يُعرف يصير `failed`. */
export function deliveryErrorOf(message: string | null | undefined): DeliveryError {
  const m = (message ?? "").trim();
  for (const code of DELIVERY_ERRORS) {
    if (code !== "failed" && m.includes(code)) return code;
  }
  return "failed";
}

/** مستند الجهة لهذا التحويل: في مجلّد الطفل نفسه ويحمل `delivery-<id>-`. */
export function isDeliveryProofPath(orphanId: string, disbursementId: string, path: string) {
  const [folder, file, ...rest] = path.split("/");
  return (
    rest.length === 0 &&
    folder === orphanId &&
    typeof file === "string" &&
    file.includes(`delivery-${disbursementId}-`)
  );
}
