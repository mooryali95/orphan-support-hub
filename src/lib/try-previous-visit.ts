/**
 * بذرة «زيارة سابقة» للتجربة (docs/design/athari-vision.ar.md، المرحلة 4).
 *
 * في أوّل زيارةٍ للتجربة لا لقطة محفوظة على الجهاز، فيقول «منذ زيارتك» إنّه لا جديد ويختفي
 * أجمل ما في الصفحة. هذه البذرة تعطيه لقطةً نموذجية: آخر شهرين أو ثلاثة كانت خطوةً قبل حالها
 * اليوم، فتظهر علامات «جديد» على قيودٍ حقيقية من سجلّ التجربة، لا على شيءٍ مختلق. تُسجَّل
 * في منفذ البيانات باسم `impact.previousVisit`، والكود الحقيقي لا يستوردها.
 */
import { registerDemo } from "@/lib/data-port";
import type { EvidenceMonth } from "@/lib/impact-evidence";

/** مرحلة كلّ قيدٍ في الزيارة السابقة، بالمعرّف نفسه الذي يحفظه `MyChildrenNow` */
export type PreviousVisit = Record<string, number>;

/**
 * يعيد كلّ قيدٍ إلى حاله اليوم، إلا أحدث `count` قيودٍ تقدّمت فوق «دُفع» بلا مشكلة: هذه تُعاد
 * خطوةً واحدة، فتظهر جديدةً منذ الزيارة السابقة. لا يمسّ قيدًا فيه مشكلة ولا شهرًا قادمًا.
 */
export function previousVisitSeed(rows: readonly EvidenceMonth[], count = 3): PreviousVisit {
  const seen: PreviousVisit = {};
  for (const r of rows) seen[r.id] = r.issue ? 0 : r.reached;
  const moved = rows
    .filter((r) => !r.upcoming && !r.issue && r.reached >= 2)
    .sort((a, b) => b.month.localeCompare(a.month) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, count));
  for (const r of moved) seen[r.id] = r.reached - 1;
  return seen;
}

let registered = false;
export function registerPreviousVisitDemo() {
  if (registered) return;
  registered = true;
  registerDemo("impact.previousVisit", async ({ data }: { data: { rows: EvidenceMonth[] } }) =>
    previousVisitSeed(data.rows),
  );
}
