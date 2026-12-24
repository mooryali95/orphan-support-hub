/**
 * مدة صلاحية رابط ربط الدعم بالأيام، محسوبةً من إرساله لا من الدفع: الرسالة تقول المدّة، ودفعةٌ وصل خبرُها متأخّراً
 * يصل صاحبَها رابطٌ يعمل المدّة كلّها. نسخةٌ من قيمة الخادم في `record_guest_payment` و`guest_receipt_mail_token`
 * (`20261230100000_payment_truth.sql`)، ويقفلها `claim-validity.test.ts`.
 */
export const CLAIM_LINK_VALID_DAYS = 30;
