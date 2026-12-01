/**
 * أشكال معرّفات التجربة التي تفتحها روابطها المباشرة: ما لا يطابقها صفحةٌ غير موجودة (404)
 * من الجذر، لا شاشةٌ فارغة. ملفٌّ خفيف بلا استيراد، فيُفحص في `loader` قبل تحميل أيّ بيانات.
 * (من ملفّات التجربة في `trial.manifest.json`.)
 */

/** معرّف الجهة المانحة النموذجية: تفتحها صفحة `/try/donor/$id`. */
export const TRY_DONOR_ID = "try-donor-1";

/** عطاءات الجلسة: `gift-sample` المزروعة، و`gift-<وقت الإنشاء>` لما أضافه الزائر. */
export const TRY_SPONSORSHIP_ID = /^gift-(?:sample|\d+)$/;

export const isTrySponsorshipId = (id: string) => TRY_SPONSORSHIP_ID.test(id);
export const isTryDonorId = (id: string) => id === TRY_DONOR_ID;
