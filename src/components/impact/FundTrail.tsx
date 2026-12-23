import { useQuery } from "@tanstack/react-query";

import { useGivingCopy } from "@/config/giving-tracks";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { getMyFundAllocations } from "@/lib/fund-allocations.functions";
import { FUND_COPY, trailByKind, type FundAllocation, type TrailKind } from "@/lib/fund-levels";
import { countryName } from "@/lib/countries";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/impact/FundTrail", {
  ar: {
    title: "أين ذهب دعمك",
    lead: "كلّ صرفٍ اعتمدته الندوة من دعمك، سطراً سطراً بعملته. لا جمع بين الأنواع ولا بين العملات.",
    sampleLead: "مثالٌ على ما سيظهر هنا حين تصرف الندوة من دعمك.",
    sample: "عيّنة",
    in: (place: string, country: string) => `في ${place}، ${country}`,
  },
  en: {
    title: "Where your support went",
    lead: "Every spend WAMY approved from your support, line by line in its own currency. No sums across kinds or currencies.",
    sampleLead: "An example of what shows here once WAMY spends from your support.",
    sample: "Sample",
    in: (place: string, country: string) => `In ${place}, ${country}`,
  },
});

/**
 * «أين ذهب دعمك» في «أثري» (docs/design/fund-levels.ar.md): لكلّ نوعٍ قائمته من
 * `my_fund_allocations` (المعتمد وحده)، المكان والطريقة والمبلغ بعملته والتاريخ، بلا مجموعٍ ولا
 * تحويل. حصّة تكاليف التشغيل سطرٌ موسومٌ «تكاليف التشغيل». لا طفل ولا صورة. التجربة تعرض عيّنةً
 * موسومة (`impact.fundAllocations`). يُحمَّل كسولاً، ولا يظهر بلا صفّ.
 */
export default function FundTrail({ className }: { className?: string }) {
  const c = useCopy(COPY);
  const fc = useCopy(FUND_COPY);
  const g = useGivingCopy();
  const locale = useLocale();
  const demo = useDemo();
  const load = useDataFn("impact.fundAllocations", getMyFundAllocations);
  const q = useQuery({
    queryKey: useDataKey(["fund-allocations"]),
    queryFn: () => load() as Promise<{ ok: boolean; items: FundAllocation[] }>,
    staleTime: 60_000,
  });
  const groups = trailByKind(q.data?.ok ? q.data.items : []);
  if (groups.length === 0) return null;
  const kindName = (k: TrailKind) =>
    k === "sponsorship" ? g.tracks.monthly.name : g.tracks[k].name;
  return (
    <section
      aria-labelledby="fund-trail"
      className={cn("rounded-2xl border border-border bg-card p-4 sm:p-5", className)}
      data-fund-trail
      {...(demo ? { "data-sample": "" } : {})}
    >
      <h2 id="fund-trail" className="flex items-center gap-2 text-h3 font-bold">
        {c.title}
        {demo && (
          <span className="rounded-full border border-bridge/50 px-2 text-caption font-bold text-bridge-ink">
            {c.sample}
          </span>
        )}
      </h2>
      <p className="mt-1 text-small leading-6 text-muted-foreground">
        {demo ? c.sampleLead : c.lead}
      </p>
      {groups.map(({ kind, rows }) => (
        <div key={kind} className="mt-4" data-trail-kind={kind}>
          <h3 className="text-title font-bold">{kindName(kind)}</h3>
          <ul className="mt-2 divide-y divide-border">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5"
                data-method={r.method}
              >
                <div className="min-w-0">
                  <p className="text-body font-semibold">
                    <span
                      className={cn(
                        "me-2 rounded-full border px-2 text-caption font-bold",
                        r.method === "operating_costs"
                          ? "border-bridge/50 text-bridge-ink"
                          : "border-border text-muted-foreground",
                      )}
                    >
                      {fc.method[r.method]}
                    </span>
                    {r.place === countryName(r.country, "ar")
                      ? countryName(r.country, locale)
                      : c.in(r.place, countryName(r.country, locale))}
                  </p>
                  <p className="text-caption text-muted-foreground">
                    {fc.level[r.level]} · {formatDate(r.spent_on, locale)}
                  </p>
                </div>
                <p className="text-body font-bold tabular-nums">
                  {formatMoneyPaid(r.amount, r.currency, locale)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
