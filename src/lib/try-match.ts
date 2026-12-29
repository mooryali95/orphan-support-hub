/**
 * عيّنة «ثلاثة أسئلة ترشّح طفلاً» في جلسة التجربة — من ملفّات التجربة (`trial.manifest.json`).
 *
 * المصدر نفسه الذي يقرؤه دليل التجربة (`TryDirectory`): أطفالٌ مولَّدون في المتصفّح بأسماءٍ
 * مستعارة وبلا صور، مرتَّبون بالأطول انتظاراً. لا شيء هنا يصل خادماً.
 */
import type { OrphanCardRow } from "@/integrations/supabase/types.extra";
import { ageBandOf, type MatchSource } from "@/lib/child-match";
import type { Locale } from "@/lib/locale";
import {
  localTryChild,
  TRY_CHILDREN,
  TRY_CURRENCY,
  TRY_CYCLE,
  TRY_WORLD_CHILDREN,
  TRY_WORLD_EXTRA,
  type TryChild,
} from "@/lib/try-demo";

const card = (c: TryChild): OrphanCardRow => ({
  id: c.id,
  code: c.code,
  display_name: c.name,
  gender: null,
  country: c.co,
  region: null,
  education_stage: null,
  age_band: ageBandOf(c.age),
  monthly_need: c.need,
  funded_monthly: c.funded,
  currency: TRY_CURRENCY,
  status: "approved",
  org_id: null,
  created_at: "",
  gap: Math.max(0, c.need - c.funded),
  building: false,
  waiting_days: c.waitingDays,
});

export function tryMatchSource(locale: Locale): MatchSource {
  const all = [...TRY_CYCLE, ...TRY_CHILDREN, ...TRY_WORLD_CHILDREN, ...TRY_WORLD_EXTRA]
    .filter((c) => c.funded < c.need)
    .sort((a, b) => b.waitingDays - a.waitingDays)
    .map((c) => card(localTryChild(c, locale)));
  return {
    sample: true,
    // الدول المختارة باليد أوّلاً (كما في قائمة «جرّب»)، ثم بقيّة الشبكة
    countries: async () => [
      ...new Set(
        [...TRY_CYCLE, ...TRY_CHILDREN].map((c) => c.co).concat(all.map((c) => c.country!)),
      ),
    ],
    find: async (f) => {
      // لا برنامج تأهيلٍ قائماً في العيّنة: المحاولة الأولى تعود فارغة فيُكمَل بالإجابات نفسها
      const rows = f.building
        ? []
        : all.filter(
            (c) =>
              (!f.country || c.country === f.country) && (!f.ageBand || c.age_band === f.ageBand),
          );
      return { rows: rows.slice(0, 24), total: rows.length, error: null };
    },
  };
}
