/**
 * الملخّص الأسبوعي للمالك (O1) ومهلة تأكيد الوصول (O2): أنواعٌ يتشاركها الخادم والواجهة.
 * تأكيد الوصول نفسه في تحويلات جهات الرعاية (`transfer_confirm_delivery`)، لا هنا.
 */

/** مهلة تأكيد الوصول بالأيام؛ مرآة `delivery_overdue_days()` (مقفلةٌ باختبارها). */
export const DELIVERY_OVERDUE_DAYS = 14;

/** أعدادٌ فقط، بلا طفل. العدّ بالتحويل: كشفٌ واحد فيه عشرون طفلاً تحويلٌ واحد. */
export type OwnerWeeklySummary = {
  since: string;
  new_sponsorships: number;
  awaiting_verification: number;
  pending_transfers: number;
  overdue_transfers: number;
  /** دفعاتٌ مضت مهلتها ولم تدخل تحويلاً. */
  unbatched_payments: number;
  /** أنصبةٌ تنتظر أسرها عند الجهات الميدانية، ولو أُغلق تحويلها. */
  waiting_family: number;
  overdue_days: number;
};
