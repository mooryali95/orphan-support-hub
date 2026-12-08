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
  // the stars' own country codes: the sample report sits in the first of them, by code
  const first = countries.map((c) => c.trim().toUpperCase()).find((c) => /^[A-Z]{2}$/.test(c));
  if (!first) return [];
  const month = now.toISOString().slice(0, 7);
  return [{ code: first, names: [], month }];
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
