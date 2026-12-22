/**
 * وضع المنصّة — مفتاحٌ واحد يقرّر كيف تظهر التجربة في الواجهات العامّة.
 *
 * - `trial` (حتى الاعتماد): باب «جرّب» ظاهرٌ في الصفحة الأولى، والقاعة تقود إلى
 *   قاعة التجربة، ولوحات الإدارة تعرض العيّنة.
 * - `live` (بعد الاعتماد وربط المنصّة التشغيلية): القاعة إلى أعداد الدليل في كلّ
 *   دولة، والتجربة رابطٌ هادئ.
 *
 * «اكفل يتيمًا» لا يتبع هذا المفتاح (قرار المالك، 22 ديسمبر 2026): اسمٌ واحد
 * بوجهةٍ واحدة في كلّ الأوضاع، وهي الدليل الحقيقي. وباب التجربة يحمل دائماً
 * كلمة «جرّب»، فلا يدخل من قرّر الكفالة إلى محاكاةٍ وهو لا يدري.
 */
import { TRIAL_ENABLED } from "@/lib/trial-gate";

export type PlatformMode = "trial" | "live";

export const PLATFORM_MODE: PlatformMode = "trial";

/** بعد الاعتماد: يبقى وضع التجربة مرئياً في الصفحة الأولى للعروض على العملاء؟ */
export const KEEP_TRIAL_PUBLIC = true;

/**
 * التجربة لا تُعدّ إلا إن وُجدت ملفّاتها (`@/lib/trial-gate`): بعد `npm run trial:remove` يقود
 * كلّ شيءٍ إلى الحقيقي ولو بقي الوضع `trial` سهواً.
 */
export const isTrial = (mode: PlatformMode = PLATFORM_MODE, trial = TRIAL_ENABLED) =>
  trial && mode === "trial";

/** وجهة «اكفل يتيمًا» العامّة: الدليل الحقيقي دائماً، في الوضعين. */
export const SPONSOR_ENTRY = "/orphans" as const;

/** هل يظهر رابط التجربة الهادئ تحت أزرار الصفحة الأولى */
export const showTrialLink = (
  mode: PlatformMode = PLATFORM_MODE,
  keep = KEEP_TRIAL_PUBLIC,
  trial = TRIAL_ENABLED,
) => trial && !isTrial(mode, trial) && keep;

/** رابط القاعة العامّ: قاعة التجربة ما دامت التجربة، وإلا القاعة الحيّة */
export const hallEntryHref = (trial = TRIAL_ENABLED) => (trial ? "/hall?try=1" : "/hall?live=1");
