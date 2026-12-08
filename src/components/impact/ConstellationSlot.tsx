import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useMemo } from "react";

import { brandFor } from "@/config/brand";
import { countryName } from "@/lib/countries";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { countryCodeOf } from "@/lib/impact-constellation";
import { useLocale } from "@/lib/locale";
import { getMyReportMonths } from "@/lib/impact-reports.functions";
import { getFocusCountries } from "@/lib/focus-countries.functions";

import type { SponsorshipLedger } from "@/lib/ledger.functions";
import type { InKindImpact, QualificationImpact } from "@/lib/support-impact";

const ImpactLens = lazy(() =>
  import("@/components/impact/lens/ImpactLens").then((m) => ({
    default: m.ImpactLens,
  })),
);

/**
 * موضع «كوكبة أثرك» في «أثري»، وهي الآن `ImpactLens` بدرجاته الثلاث «أنت · الدول · الصورة كلّها» (`docs/design/impact-constellation.ar.md`): بين بطاقات الأنواع
 * و«سجلّ الأثر»، فالسجلّ تحتها بديلها النصّي الكامل. تُستورد الكوكبة كسولاً هنا وحده (قطعةٌ
 * مستقلّة خارج ميزانية الصفحة)، ولا تُرسم قبل أن تصل سجلّات الكفالة، فلا هيكل ولا قفزة.
 */
type SlotProps = {
  /** the sponsor's own ledgers; empty while they load */
  ledgers: readonly SponsorshipLedger[];
  qualification?: readonly QualificationImpact[];
  inKind?: readonly InKindImpact[];
  /** trial: sample data, labelled «عيّنة» by the constellation itself */
  sample?: boolean;
  /** K5: star ids new since the last visit, from «أثري»'s «جديد» snapshot */
  fresh?: readonly string[];
  className?: string;
};

export function ConstellationSlot(props: SlotProps) {
  const { ledgers, qualification = [], inKind = [] } = props;
  if (ledgers.length + qualification.length + inKind.length === 0) return null;
  return <Sky {...props} />;
}

function Sky({ ledgers, qualification = [], inKind = [], sample, fresh, className }: SlotProps) {
  /* K7: published office report months in the sponsor's own countries, by the records' own
     country codes (never a name; country code + month only); the trial answers with its sample through the data port. A failed read: no halo. */
  const countries = useMemo(
    () =>
      [
        ...new Set(
          [
            ...ledgers.map((l) => countryCodeOf(l.orphan.country_code, l.orphan.country)),
            ...[...qualification, ...inKind].map((p) => countryCodeOf(p.countryCode)),
          ].filter((c): c is string => !!c),
        ),
      ].sort(),
    [ledgers, qualification, inKind],
  );
  const fetchReports = useDataFn("impact.reportMonths", getMyReportMonths);
  const reports = useQuery({
    queryKey: useDataKey(["impact", "report-months", countries.join("|")]),
    queryFn: () => fetchReports({ data: { countries } }),
    staleTime: 10 * 60_000,
    retry: false,
  }).data?.reports;
  /* live: «الدول» draws the core countries only; the trial keeps the whole network. A failed
     read draws no dot (the list still names every country). */
  const focus = useQuery({
    queryKey: ["focus-countries"],
    queryFn: () => getFocusCountries(),
    enabled: !sample,
    staleTime: 30 * 60_000,
    retry: false,
  });
  const locale = useLocale();
  const b = brandFor(locale);
  // «تقارير منشورة من مكاتب الندوة في {البلد}»: نصٌّ لا شعار داخل الكوكبة. في التجربة لا مكتب
  // على طفلٍ متخيَّل، بل «مثالٌ على ما سيعرضه مكتب الندوة».
  const places = [...new Set((reports ?? []).map((r) => countryName(r.code, locale)))];
  const reportLine =
    places.length === 0
      ? null
      : sample
        ? b.ownerTrialNote
        : b.ownerReportLine(places.join(locale === "ar" ? "، " : ", "));
  return (
    <>
      <Suspense fallback={null}>
        <ImpactLens
          {...(sample ? {} : { focus: focus.isError ? [] : (focus.data ?? []) })}
          ledgers={ledgers}
          qualification={qualification}
          inKind={inKind}
          {...(reports ? { reports } : {})}
          {...(fresh && fresh.length > 0 ? { fresh } : {})}
          {...(sample ? { sample } : {})}
          {...(className ? { className } : {})}
        />
      </Suspense>
      {reportLine && (
        <p className="mt-2 text-small text-muted-foreground text-pretty" data-owner-report-line>
          {reportLine}
        </p>
      )}
    </>
  );
}
