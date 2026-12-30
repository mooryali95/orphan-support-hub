import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Building2, ChevronDown, FileText, ImagePlus, Loader2, Plus, Trash2 } from "lucide-react";

import { OfficeChecklist } from "@/components/offices/OfficeChecklist";
import { OfficePledges, useOfficePledges } from "@/components/offices/OfficePledges";
import { FieldKit } from "@/components/offices/FieldKit";
import { useAuth } from "@/hooks/useAuth";
import { copyOf, defineCopy, useCopy, useLocale } from "@/lib/locale";
import { DashboardShell } from "@/components/DashboardShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { formatDate } from "@/lib/format";
import {
  getOfficeDashboard,
  saveOfficeReport,
  type OfficeReport,
  useWorkspaceLabels,
} from "@/lib/workspaces.functions";
import { cn } from "@/lib/utils";
import { pageTitle } from "@/config/brand";
import { FilePicker } from "@/components/kit/FilePicker";
import type { BandFigure } from "@/components/kit/RoleBand";
import { SectionJump } from "@/components/kit/SectionJump";
import { PanelSkeleton } from "@/components/admin/PanelState";
import { Failed } from "@/components/admin/overview/parts";
import { StateChip, type ChipTone } from "@/components/ui/state-chip";
import { jumpTo } from "@/lib/jump-to";
import { toast } from "sonner";
import { openPrivateFile, usePrivateFile } from "@/hooks/usePrivateFile";

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const COPY_HEAD = defineCopy("routes/office.head", {
  ar: { title: "لوحة المكتب" },
  en: { title: "Office dashboard" },
});

const COPY = defineCopy("routes/office", {
  ar: {
    ...COPY_HEAD.ar,
    role: "المكتب الميداني",
    failed: "تعذّرت قراءة لوحة المكتب",
    failedText: "بيانات المكتب غائبة الآن، وليست فارغة.",
    retry: "أعد المحاولة",
    fPledges: "تعهّدات تنتظر التسليم",
    fReview: "تقارير قيد المراجعة",
    jump: "أقسام اللوحة",
    jPledges: "التسليم",
    jVisit: "زيارة ميدانية",
    jReport: "تقرير جديد",
    jReports: "التقارير",
    jSetup: "بدء التشغيل",
    newReportHint: "افتح النموذج واكتب ما أُنجز. تُحفظ الكتابة على هذا الجهاز.",
    pickFiles: "اختر صوراً أو مرفقات",
    wholeCountry: "الدولة كلّها",
    noAccessA: "لا تملك الاطّلاع على هذا المكتب.",
    portals: "بواباتي",
    groups: "المجموعات",
    orphans: "المستفيدون المعتمدون",
    reports: "التقارير",
    noReports: "لا تقارير بعد.",
    status: { draft: "مسودّة", submitted: "مرفوع للمراجعة", published: "منشور" } as Record<
      OfficeReport["status"],
      string
    >,
    newReport: "تقرير جديد",
    rTitle: "العنوان",
    rBody: "التفاصيل",
    metrics: "المؤشّرات",
    metricsHint: "أسماءٌ تختارها: زيارات، حقائب موزّعة، حضور…",
    metricName: "اسم المؤشّر",
    metricValue: "القيمة",
    removeMetric: "حذف المؤشّر",
    addMetric: "مؤشّر",
    files: (n: number) => `صور ومرفقات (${n})`,
    consent: "أُقرّ أن هذه الصور لا تُظهر وجه طفلٍ إلا بموافقةٍ موثّقة على النشر.",
    saveDraft: "حفظ مسودّة",
    submit: "رفع للمراجعة",
    publish: "نشر",
    uploadFailed: "تعذّر رفع بعض الملفات (صور أو PDF حتى 10 م.ب).",
    saveFailed: "تعذّر الحفظ.",
    saved: "حُفظ التقرير.",
    photoAlt: "صورة من تقرير المكتب",
    fileDenied: "تعذّر فتح الملفّ: قد لا تكون عضواً في هذا المكتب الآن.",
  },
  en: {
    ...COPY_HEAD.en,
    role: "Field office",
    failed: "The office dashboard could not be read",
    failedText: "The office's data is missing right now, not empty.",
    retry: "Try again",
    fPledges: "Pledges awaiting delivery",
    fReview: "Reports under review",
    jump: "Sections of this screen",
    jPledges: "Delivery",
    jVisit: "Field visit",
    jReport: "New report",
    jReports: "Reports",
    jSetup: "Setup",
    newReportHint: "Open the form and write what was done. Your writing is kept on this device.",
    pickFiles: "Choose photos or attachments",
    wholeCountry: "Whole country",
    noAccessA: "You don't have access to this office.",
    portals: "My portals",
    groups: "Groups",
    orphans: "Approved beneficiaries",
    reports: "Reports",
    noReports: "No reports yet.",
    status: { draft: "Draft", submitted: "Submitted for review", published: "Published" } as Record<
      OfficeReport["status"],
      string
    >,
    newReport: "New report",
    rTitle: "Title",
    rBody: "Details",
    metrics: "Indicators",
    metricsHint: "Names you choose: visits, bags distributed, attendance…",
    metricName: "Indicator name",
    metricValue: "Value",
    removeMetric: "Remove indicator",
    addMetric: "Indicator",
    files: (n: number) => `Photos and attachments (${n})`,
    consent: "I confirm these photos show no child's face without documented consent to publish.",
    saveDraft: "Save draft",
    submit: "Submit for review",
    publish: "Publish",
    uploadFailed: "Some files could not be uploaded (images or PDF up to 10 MB).",
    saveFailed: "It could not be saved.",
    saved: "Report saved.",
    photoAlt: "Photo from the office report",
    fileDenied: "Could not open the file. You may no longer be a member of this office.",
  },
});

export const Route = createFileRoute("/_authenticated/office/$officeId")({
  head: ({ match }) => ({
    meta: [
      { title: pageTitle(copyOf(COPY_HEAD, match.context.locale ?? "ar").title, false) },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OfficePage,
});

function OfficePage() {
  const { officeId } = Route.useParams();
  const t = useCopy(COPY);
  const locale = useLocale();
  const labels = useWorkspaceLabels();
  const { isAdmin } = useAuth();
  const fetchDash = useServerFn(getOfficeDashboard);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["office", officeId],
    queryFn: () => fetchDash({ data: { officeId } }),
  });

  const pledges = useOfficePledges(officeId, Boolean(data?.dashboard));

  if (isPending) {
    return (
      <DashboardShell title={t.title}>
        <PanelSkeleton shape="rows" count={4} />
      </DashboardShell>
    );
  }
  // انقطاعٌ لا رفض: من تعذّرت عليه القراءة لا يُقال له «لا تملك الاطّلاع».
  if (isError) {
    return (
      <DashboardShell title={t.title}>
        <Failed
          title={t.failed}
          text={t.failedText}
          retry={t.retry}
          onRetry={() => void refetch()}
        />
      </DashboardShell>
    );
  }
  const d = data?.dashboard;
  if (!d) {
    return (
      <DashboardShell title={t.title}>
        <p className="text-sm text-muted-foreground">
          {t.noAccessA}{" "}
          <Link to="/workspaces" className="underline">
            {t.portals}
          </Link>
        </p>
      </DashboardShell>
    );
  }

  const num = (v: number) => v.toLocaleString(locale, { numberingSystem: "latn" });
  const figures: BandFigure[] = [
    {
      label: t.fPledges,
      value: pledges.data ? num(pledges.data.length) : null,
      waiting: pledges.isPending,
      dot: "bg-gold",
      onClick: () => jumpTo("office-pledges"),
    },
    {
      label: t.fReview,
      value: num(d.reports.submitted),
      dot: "bg-gold-soft",
      onClick: () => jumpTo("office-reports"),
    },
    { label: t.orphans, value: num(d.orphans) },
    { label: t.groups, value: num(d.groups) },
  ];
  const totals = (["qualification", "in_kind"] as const).map((k) => ({
    label: labels.kind[k] ?? "",
    value: num(d.pledges[k]?.amount ?? 0),
  }));
  // مكتبٌ لم يبدأ بعد يرى خطوات التشغيل أوّلاً، والعامل يراها في الجانب.
  const starting = d.orphans === 0;
  const setup = <OfficeChecklist d={d} isAdmin={isAdmin} />;

  return (
    <DashboardShell
      title={d.office.name}
      description={`${d.office.region ?? t.wholeCountry}، ${d.office.country}`}
      band={{ role: t.role, icon: <Building2 />, figures }}
    >
      <SectionJump
        label={t.jump}
        className="-mx-4 mb-6 lg:hidden"
        items={[
          ...(starting ? [{ id: "office-checklist", label: t.jSetup }] : []),
          { id: "office-pledges", label: t.jPledges },
          { id: "field-kit", label: t.jVisit },
          { id: "office-new-report", label: t.jReport },
          ...(starting ? [] : [{ id: "office-checklist", label: t.jSetup }]),
          { id: "office-reports", label: t.jReports },
        ]}
      />
      {starting && <div className="mb-8">{setup}</div>}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-8">
          <OfficePledges officeId={officeId} canWrite={d.can_write} totals={totals} />
          {d.can_write && <FieldKit officeId={officeId} />}
          {d.can_write && <ReportForm officeId={officeId} canPublish={d.can_publish} />}
        </div>
        <div className="min-w-0 space-y-8">
          {!starting && setup}
          <section aria-labelledby="office-reports">
            <h2 id="office-reports" className="text-lg font-bold">
              {t.reports}
            </h2>
            {(data?.reports ?? []).length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">{t.noReports}</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {data!.reports.map((r) => (
                  <li
                    key={r.id}
                    className="rounded-2xl border border-border bg-card p-4 shadow-soft"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-semibold">
                        <FileText className="size-4" />
                        {r.title}
                      </span>
                      <StateChip tone={REPORT_TONE[r.status]}>{t.status[r.status]}</StateChip>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDate(r.created_at, locale)}
                    </p>
                    {r.body && <p className="mt-2 whitespace-pre-line text-sm">{r.body}</p>}
                    {Object.keys(r.metrics).length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {Object.entries(r.metrics).map(([k, v]) => (
                          <Badge key={k} variant="outline">
                            {k}: {String(v)}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {r.attachments.length > 0 && <Gallery paths={r.attachments} />}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </DashboardShell>
  );
}

const REPORT_TONE: Record<OfficeReport["status"], ChipTone> = {
  draft: "neutral",
  submitted: "warning",
  published: "success",
};

function ReportForm({ officeId, canPublish }: { officeId: string; canPublish: boolean }) {
  const t = useCopy(COPY);
  const save = useServerFn(saveOfficeReport);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [metrics, setMetrics] = useState<Array<{ key: string; value: string }>>([]);
  const [files, setFiles] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const draftKey = `office-draft:${officeId}`;

  // المسودّة تُحفظ في المتصفّح أثناء الكتابة: انقطاع الشبكة في الميدان لا
  // يُضيع ما كُتب. والصور تُرفع حين يعود الاتصال.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as { title?: string; body?: string; metrics?: typeof metrics };
      // كتابةٌ لم تُرسل بعد: النموذج يُفتح بها ولا تختبئ خلف العنوان
      if (d.title || d.body || d.metrics?.length) setOpen(true);
      if (d.title) setTitle(d.title);
      if (d.body) setBody(d.body);
      if (d.metrics) setMetrics(d.metrics);
    } catch {
      /* تخزين المتصفّح غير متاح: لا مسودّة، ولا خطأ */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ title, body, metrics }));
    } catch {
      /* لا شيء */
    }
  }, [draftKey, title, body, metrics]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // الرفع من المتصفّح بجلسة المستخدم: سياسة الخزنة تقبل مجلّد مكتبه وحده.
  async function upload(list: File[]) {
    if (list.length === 0) return;
    setBusy(true);
    setMsg(null);
    const added: string[] = [];
    for (const file of list.slice(0, 30 - files.length)) {
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
      const path = `${officeId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("office-media").upload(path, file);
      if (error) {
        setMsg(t.uploadFailed);
        continue;
      }
      added.push(path);
    }
    setFiles((f) => [...f, ...added]);
    setBusy(false);
  }

  async function submit(status: "draft" | "submitted" | "published") {
    setBusy(true);
    setMsg(null);
    const m: Record<string, number | string> = {};
    for (const { key, value } of metrics) {
      if (!key.trim()) continue;
      const n = Number(value);
      m[key.trim()] = value.trim() !== "" && Number.isFinite(n) ? n : value.trim();
    }
    const res = await save({
      data: { officeId, title, body, metrics: m, attachments: files, status, consent },
    });
    setBusy(false);
    if (!res.ok) {
      setMsg(t.saveFailed);
      return;
    }
    setTitle("");
    setBody("");
    setMetrics([]);
    setFiles([]);
    setConsent(false);
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* لا شيء */
    }
    setMsg(t.saved);
    await qc.invalidateQueries({ queryKey: ["office", officeId] });
  }

  return (
    <section
      aria-labelledby="office-new-report"
      className="rounded-2xl border border-border bg-card shadow-soft"
    >
      <h2 id="office-new-report" className="text-lg font-bold">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="office-report-form"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center gap-3 rounded-2xl p-5 text-start focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <span className="min-w-0 flex-1">
            {t.newReport}
            <span className="block text-sm leading-7 font-normal text-muted-foreground">
              {t.newReportHint}
            </span>
          </span>
          <ChevronDown
            className={cn("size-5 shrink-0 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </h2>
      <div id="office-report-form" hidden={!open} className={cn("gap-4 px-5 pb-5", open && "grid")}>
        <div>
          <Label htmlFor="r-title">{t.rTitle}</Label>
          <Input id="r-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="r-body">{t.rBody}</Label>
          <Textarea id="r-body" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>

        <div>
          <p className="text-sm font-semibold">{t.metrics}</p>
          <p className="text-xs text-muted-foreground">{t.metricsHint}</p>
          <div className="mt-2 space-y-2">
            {metrics.map((row, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  aria-label={t.metricName}
                  value={row.key}
                  onChange={(e) =>
                    setMetrics((all) =>
                      all.map((r, j) => (j === i ? { ...r, key: e.target.value } : r)),
                    )
                  }
                />
                <Input
                  aria-label={t.metricValue}
                  value={row.value}
                  onChange={(e) =>
                    setMetrics((all) =>
                      all.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)),
                    )
                  }
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t.removeMetric}
                  onClick={() => setMetrics((all) => all.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => setMetrics((all) => [...all, { key: "", value: "" }])}
            >
              <Plus className="size-4" />
              {t.addMetric}
            </Button>
          </div>
        </div>

        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium">
            <ImagePlus className="size-4" aria-hidden="true" />
            {t.files(files.length)}
          </p>
          <FilePicker
            large
            multiple
            label={t.pickFiles}
            capture="environment"
            showName={false}
            busy={busy}
            onPickAll={(list) => void upload(list)}
          />
          {files.length > 0 && (
            <label className="mt-2 flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              {t.consent}
            </label>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy || title.trim().length < 3 || (files.length > 0 && !consent)}
            variant="outline"
            onClick={() => submit("draft")}
          >
            {t.saveDraft}
          </Button>
          <Button
            disabled={busy || title.trim().length < 3 || (files.length > 0 && !consent)}
            onClick={() => submit("submitted")}
          >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {t.submit}
          </Button>
          {canPublish && (
            <Button
              disabled={busy || title.trim().length < 3 || (files.length > 0 && !consent)}
              variant="secondary"
              onClick={() => submit("published")}
            >
              {t.publish}
            </Button>
          )}
        </div>
        {msg && (
          <p role="status" className="text-sm text-muted-foreground">
            {msg}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * معرض صور التقرير — لأعضاء المكتب وحدهم: روابط موقّعة قصيرة العمر من
 * الخزنة الخاصّة، لا روابط ثابتة تُتداول.
 */
function Gallery({ paths }: { paths: string[] }) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
      {paths.map((path) => (
        <GalleryItem key={path} path={path} />
      ))}
    </div>
  );
}

/**
 * مرفقٌ واحد: يُنزَّل بجلسة العضو ويُعرض من ذاكرة الصفحة. لا رابط موقَّعاً
 * يبقى صالحاً بعد إزالة العضو من المكتب — كلّ فتحٍ تفحصه سياسة الخزنة لحظتها.
 */
function GalleryItem({ path }: { path: string }) {
  const t = useCopy(COPY);
  const pdf = /\.pdf$/i.test(path);
  const { url } = usePrivateFile(OFFICE_MEDIA, pdf ? null : path);
  const open = () => {
    void openPrivateFile(OFFICE_MEDIA, path).then((ok) => {
      if (!ok) toast.error(t.fileDenied);
    });
  };
  if (pdf) {
    return (
      <button
        type="button"
        onClick={open}
        className="flex aspect-square items-center justify-center rounded-lg border border-border text-xs"
      >
        PDF
      </button>
    );
  }
  if (!url)
    return <div className="aspect-square w-full rounded-lg bg-secondary" aria-hidden="true" />;
  return (
    <button type="button" onClick={open} className="block">
      <img src={url} alt={t.photoAlt} className="aspect-square w-full rounded-lg object-cover" />
    </button>
  );
}

const OFFICE_MEDIA = "office-media";
