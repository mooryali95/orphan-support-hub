import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { StateChip } from "@/components/ui/state-chip";
import { countryName } from "@/lib/countries";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { formatDate } from "@/lib/format";
import { reviewOfficeReport } from "@/lib/inbox.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import {
  getOfficeReportsAdmin,
  type AdminOfficeReport,
} from "@/lib/office-reports-admin.functions";

const COPY = defineCopy("components/admin/OfficeReportsAdmin", {
  ar: {
    title: "تقارير المكاتب",
    lead: "يرفع المكتب تقريره من بوابته، وتنشره الإدارة هنا أو تعيده مسودّة. أول تقريرٍ منشور في دولةٍ بعد دفع الضيف يرسل له تذكير التسجيل، دون اسم طفلٍ أو صورته أو محتوى التقرير.",
    filter: "الحالة",
    all: "الكل",
    status: { draft: "مسودّة", submitted: "مرفوع للمراجعة", published: "منشور" },
    empty: "لا تقارير بهذه الحالة.",
    emptyNext: "يكتب المكتب تقريره من بوابته ويرفعه، فيظهر هنا للمراجعة.",
    period: "الفترة",
    attachments: (n: number) => `${n} مرفقات`,
    waiting: (n: number) => `${n} من الضيوف ينتظرون تذكير أول تقرير في هذه الدولة`,
    publish: "انشر",
    back: "أعِد مسودّة",
    openOffice: "افتح بوابة المكتب",
    done: "تمّ",
    failed: "تعذّر التنفيذ",
    notSubmitted: "لم يعد التقرير مرفوعاً. حدّث الصفحة.",
  },
  en: {
    title: "Office reports",
    lead: "An office submits its report from its portal; admins publish it here or return it to draft. The first published report in a country after a guest paid sends that guest the sign up reminder, with no child's name, photo or report content.",
    filter: "Status",
    all: "All",
    status: { draft: "Draft", submitted: "Submitted for review", published: "Published" },
    empty: "No reports with this status.",
    emptyNext:
      "An office writes and submits its report from its portal, and it shows here for review.",
    period: "Period",
    attachments: (n: number) => `${n} attachments`,
    waiting: (n: number) => `${n} guests in this country await the first report reminder`,
    publish: "Publish",
    back: "Return to draft",
    openOffice: "Open office portal",
    done: "Done",
    failed: "Could not complete",
    notSubmitted: "This report is no longer submitted. Refresh the page.",
  },
});

type Res<T> = { ok: true; data: T } | { ok: false; error: string };
type Filter = "submitted" | "published" | "draft" | "all";

/** مراجعة تقارير المكاتب ونشرها من الإدارة، على جدول office_reports القائم. */
export default function OfficeReportsAdmin() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>("submitted");
  const key = useDataKey(["office-reports-admin", filter]);
  const list = useDataFn("admin.officeReports", getOfficeReportsAdmin);
  const review = useDataFn("admin.officeReports.review", reviewOfficeReport);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: key,
    queryFn: () =>
      list({ data: { status: filter === "all" ? null : filter } }) as Promise<
        Res<AdminOfficeReport[]>
      >,
  });
  const rows = data && data.ok ? data.data : [];

  async function decide(id: string, publish: boolean) {
    try {
      const res = (await review({ data: { id, publish } })) as {
        ok: boolean;
        error: string | null;
      };
      if (!res.ok) {
        toast.error(res.error?.includes("report_not_submitted") ? t.notSubmitted : t.failed);
        return;
      }
      toast.success(t.done);
      await qc.invalidateQueries({ queryKey: ["office-reports-admin"], exact: false });
      await refetch();
    } catch {
      toast.error(t.failed);
    }
  }

  return (
    <section className="space-y-4" data-office-reports-admin>
      <header>
        <h3 className="text-base font-bold">{t.title}</h3>
        <p className="text-muted-foreground mt-1 max-w-prose text-sm leading-6">{t.lead}</p>
      </header>
      <label className="text-sm">
        <span className="text-muted-foreground block text-xs">{t.filter}</span>
        <select
          className="border-border bg-background min-h-11 rounded-lg border px-2"
          value={filter}
          onChange={(e) => setFilter(e.target.value as Filter)}
        >
          <option value="submitted">{t.status.submitted}</option>
          <option value="published">{t.status.published}</option>
          <option value="draft">{t.status.draft}</option>
          <option value="all">{t.all}</option>
        </select>
      </label>
      <PanelState
        pending={isPending}
        failed={isError || (data ? !data.ok : false)}
        onRetry={() => void refetch()}
        empty={rows.length === 0}
        emptyTitle={t.empty}
        emptyNext={t.emptyNext}
      >
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="border-border rounded-2xl border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{r.title}</span>
                <StateChip
                  tone={
                    r.status === "published"
                      ? "success"
                      : r.status === "submitted"
                        ? "warning"
                        : "neutral"
                  }
                >
                  {t.status[r.status]}
                </StateChip>
              </div>
              <p className="text-muted-foreground mt-1">
                {r.office} · {countryName(r.country, locale)}
                {r.period_start && ` · ${t.period}: ${formatDate(r.period_start, locale)}`}
                {r.period_end && ` ${formatDate(r.period_end, locale)}`}
                {r.attachments_count > 0 && ` · ${t.attachments(r.attachments_count)}`}
              </p>
              {r.waiting_guests > 0 && r.status !== "published" && (
                <p className="mt-1 text-xs">{t.waiting(r.waiting_guests)}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                {r.status === "submitted" && (
                  <>
                    <Button size="sm" onClick={() => void decide(r.id, true)}>
                      {t.publish}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void decide(r.id, false)}>
                      {t.back}
                    </Button>
                  </>
                )}
                <Button asChild size="sm" variant="ghost">
                  <Link to="/office/$officeId" params={{ officeId: r.office_id }}>
                    {t.openOffice}
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </PanelState>
    </section>
  );
}
