import { useInfiniteQuery } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { useState } from "react";

import { Busy, Failed, NeedsUpdate } from "@/components/admin/data/shared";
import { SOURCES_COPY } from "@/components/admin/data/sources-copy";
import { LoadMore } from "@/components/admin/data/keyset";
import { Name } from "@/components/kit/Name";
import { Button } from "@/components/ui/button";
import { countryName } from "@/lib/countries";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { useDemo } from "@/lib/demo-mode";
import { formatDate } from "@/lib/format";
import {
  AUDIT_DAYS,
  detailPairs,
  NO_FILTERS,
  parseAuditFilters,
  sinceOf,
  type AuditFilters,
  type AuditRow,
} from "@/lib/governance";
import { getAuditLog } from "@/lib/governance.functions";
import { useActivityWords } from "@/lib/activity-words";
import { useCopy, useLocale } from "@/lib/locale";

import { GOVERNANCE_COPY } from "./copy";

const SELECT =
  "border-input bg-background block min-h-11 w-full rounded-xl border px-3 text-sm focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none";

/**
 * عارض `audit_log` للإدارة: مرشّحات الفعل والكيان والدولة والمدّة، وصفحاتٌ بالمؤشّر.
 * القاعدة (`admin_audit_log`) لا تعيد قيم الحقول ولا معرّف الطفل، فرمز الملفّ يكفي.
 */
export function AuditLogViewer() {
  const t = useCopy(GOVERNANCE_COPY);
  const words = useActivityWords();
  const fields = useCopy(SOURCES_COPY).fields as Record<string, string>;
  const locale = useLocale();
  const demo = useDemo();
  const [filters, setFilters] = useState<AuditFilters>(NO_FILTERS);
  const [now] = useState(() => Date.now());
  const fetchLog = useDataFn("governance.auditLog", getAuditLog);
  const q = useInfiniteQuery({
    queryKey: useDataKey(["audit-log", filters]),
    initialPageParam: null as { at: string; id: string } | null,
    queryFn: ({ pageParam }) =>
      fetchLog({
        data: {
          action: filters.action,
          entity: filters.entity,
          country: filters.country,
          since: sinceOf(filters.days, now),
          beforeAt: pageParam?.at ?? null,
          beforeId: pageParam?.id ?? null,
        },
      }),
    getNextPageParam: (last) => {
      if (!last.ok || !last.data.has_more) return undefined;
      const r = last.data.rows[last.data.rows.length - 1];
      return r ? { at: r.at, id: r.id } : undefined;
    },
  });
  const first = q.data?.pages[0];
  if (first && !first.ok && first.error === "admin_only") return null;
  const facets = first?.ok ? first.data.facets : null;
  const rows: AuditRow[] = (q.data?.pages ?? []).flatMap((p) => (p.ok ? p.data.rows : []));
  const countries = [...new Set(rows.map((r) => r.country).filter(Boolean) as string[])].sort();
  const set = (k: keyof AuditFilters, v: string) =>
    setFilters((f) => parseAuditFilters({ ...stringify(f), [k]: v }));

  return (
    <section aria-labelledby="audit-title" className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id="audit-title" className="font-display text-xl font-bold">
          {t.auditTitle}
        </h4>
        {demo && (
          <span className="bg-bridge/15 text-bridge-ink inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption font-bold">
            <FlaskConical className="size-3" aria-hidden="true" />
            {t.sample}
          </span>
        )}
      </div>
      <p className="text-muted-foreground mt-1 text-sm leading-7">{t.auditLead}</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Filter id="audit-action" label={t.action}>
          <select
            id="audit-action"
            className={SELECT}
            value={filters.action ?? ""}
            onChange={(e) => set("action", e.target.value)}
          >
            <option value="">{t.any}</option>
            {(facets?.actions ?? (filters.action ? [filters.action] : [])).map((a) => (
              <option key={a} value={a}>
                {words.action(a)}
              </option>
            ))}
          </select>
        </Filter>
        <Filter id="audit-entity" label={t.entity}>
          <select
            id="audit-entity"
            className={SELECT}
            value={filters.entity ?? ""}
            onChange={(e) => set("entity", e.target.value)}
          >
            <option value="">{t.any}</option>
            {(facets?.entities ?? (filters.entity ? [filters.entity] : [])).map((a) => (
              <option key={a} value={a}>
                {words.thing(a)}
              </option>
            ))}
          </select>
        </Filter>
        <Filter id="audit-country" label={t.country}>
          <select
            id="audit-country"
            className={SELECT}
            value={filters.country ?? ""}
            onChange={(e) => set("country", e.target.value)}
          >
            <option value="">{t.any}</option>
            {[...new Set([...countries, ...(filters.country ? [filters.country] : [])])].map(
              (c) => (
                <option key={c} value={c}>
                  {countryName(c, locale)}
                </option>
              ),
            )}
          </select>
        </Filter>
        <Filter id="audit-days" label={t.period}>
          <select
            id="audit-days"
            className={SELECT}
            value={filters.days ?? ""}
            onChange={(e) => set("days", e.target.value)}
          >
            <option value="">{t.any}</option>
            {AUDIT_DAYS.map((d) => (
              <option key={d} value={d}>
                {t.days[d]}
              </option>
            ))}
          </select>
        </Filter>
      </div>
      <Button
        type="button"
        variant="ghost"
        className="mt-2 min-h-11"
        disabled={filters === NO_FILTERS}
        onClick={() => setFilters(NO_FILTERS)}
      >
        {t.clear}
      </Button>

      <div className="mt-3">
        {q.isPending ? (
          <Busy />
        ) : first && !first.ok ? (
          first.missing ? (
            <NeedsUpdate />
          ) : (
            <Failed onRetry={() => void q.refetch()} />
          )
        ) : rows.length === 0 ? (
          <p className="border-border text-muted-foreground rounded-2xl border border-dashed p-6 text-center text-sm">
            {t.auditEmpty}
          </p>
        ) : (
          <ul className="divide-border border-border divide-y rounded-2xl border">
            {rows.map((r) => (
              <li key={r.id} className="grid gap-1 p-3 text-sm sm:grid-cols-[10rem_1fr]">
                <time dateTime={r.at} className="text-muted-foreground text-xs tabular-nums">
                  {formatDate(r.at, locale)}
                </time>
                <div className="min-w-0">
                  <p className="leading-7">
                    <span className="font-semibold">
                      <Name>{r.actor ?? t.system}</Name>
                    </span>
                    {": "}
                    {words.action(r.action)}
                    {r.code && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <bdi dir="ltr">{r.code}</bdi>
                      </>
                    )}
                    {r.country && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{countryName(r.country, locale)}</span>
                      </>
                    )}
                  </p>
                  {detailPairs(r.detail).length > 0 && (
                    <dl className="text-muted-foreground mt-1 flex flex-wrap gap-x-3 text-xs">
                      {detailPairs(r.detail).map(([k, v]) => (
                        <div key={k} className="flex gap-1">
                          <dt>{words.key(k)}:</dt>
                          <dd>
                            <Name>
                              {k === "field" ? (fields[v] ?? words.value(v)) : words.value(v)}
                            </Name>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <LoadMore
          hasMore={q.hasNextPage}
          loadingMore={q.isFetchingNextPage}
          loadMore={() => void q.fetchNextPage()}
        />
      </div>
    </section>
  );
}

function stringify(f: AuditFilters): Record<string, string> {
  return {
    action: f.action ?? "",
    entity: f.entity ?? "",
    country: f.country ?? "",
    days: f.days ? String(f.days) : "",
  };
}

function Filter({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold">
        {label}
      </label>
      {children}
    </div>
  );
}
