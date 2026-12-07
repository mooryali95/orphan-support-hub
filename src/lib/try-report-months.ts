/**
 * K7 في التجربة: تقرير مكتبٍ منشور عيّنةً في أولى دول نجوم الزائر، هذا الشهر، فتظهر الهالة
 * على كوكبة `/try/impact` الموسومة «عيّنة». يُسجَّل في منفذ البيانات باسم `impact.reportMonths`،
 * والكود الحقيقي لا يستوردها؛ في الحيّ يقرأ الخادم دول الكافل نفسه ولا يأخذ القائمة من المتصفّح.
 */
import { registerDemo } from "@/lib/data-port";
import type { PublishedReport } from "@/lib/impact-constellation";

export function sampleReportMonths(
  countries: readonly string[],
  now: Date = new Date(),
): PublishedReport[] {
  const first = countries.find((c) => c.trim().length > 0);
  if (!first) return [];
  const month = now.toISOString().slice(0, 7);
  return [{ code: `TRY-${first.trim()}`, names: [first.trim()], month }];
}

let registered = false;
export function registerReportMonthsDemo() {
  if (registered) return;
  registered = true;
  registerDemo("impact.reportMonths", async ({ data }: { data?: { countries?: string[] } }) => ({
    ok: true as const,
    reports: sampleReportMonths(data?.countries ?? []),
  }));
}
