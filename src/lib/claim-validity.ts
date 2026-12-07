/**
 * مدة صلاحية رابط ربط الدعم بالأيام، محسوبةً من الدفع. نسخةٌ من قيمة الخادم:
 * `paid_at + interval '30 days'` في `record_guest_payment` و`guest_receipt_mail_token`
 * (`20261211100000_guest_supports.sql`)، ويقفلها `claim-validity.test.ts`.
 */
export const CLAIM_LINK_VALID_DAYS = 30;
