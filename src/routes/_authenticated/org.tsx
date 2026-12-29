import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { Eye, FileText, GraduationCap, HandHeart, PencilLine, Plus, UserRound } from "lucide-react";
import { OrgInbox, useOrgInbox } from "@/components/org/OrgInbox";
import { OrgPledges } from "@/components/org/OrgPledges";
import { OrphanProfilePanel } from "@/components/profile/OrphanProfilePanel";
import { OrgFileFacts } from "@/components/org/OrgFileFacts";
import { OrgCompletenessLine, RejectionLine, ReviewNotes } from "@/components/org/OrgFileNotes";
import { getProfileCompleteness } from "@/lib/profile.functions";
import type { BandFigure } from "@/components/kit/RoleBand";
import { DashboardShell } from "@/components/DashboardShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getMyOrgKyc, getMyOrgWorkspace } from "@/lib/org.functions";
import { OrgRegistration } from "@/components/org/OrgRegistration";
import { QualificationManager } from "@/components/qualification/QualificationManager";
import { OrphanIntakeForm } from "@/components/intake/OrphanIntakeForm";
import { ReportForm } from "@/components/impact/ReportForm";
import { brandFor, pageTitle } from "@/config/brand";
import { PanelSkeleton } from "@/components/admin/PanelState";
import { Failed, Quiet } from "@/components/admin/overview/parts";
import { jumpTo } from "@/lib/jump-to";
import { countOrgFiles, orderOrgFiles, orgFileGroup, type OrgFileGroup } from "@/lib/org-files";
import { cn } from "@/lib/utils";
import { copyOf, defineCopy, useCopy } from "@/lib/locale";

// تحويلات الكفالات في قطعتها: لا تزيد وزن الصفحة قبل أن تُرسم.
const OrgTransfers = lazy(() => import("@/components/org/OrgTransfers"));

/** ما يقرؤه `head` وحده: يبقى في الحزمة المشتركة، وبقيّة النصوص مع مكوّن الصفحة. */
const ORG_COPY_HEAD = defineCopy("routes/org.head", {
  ar: {
    pageTitle: "مساحة الجهة الميدانية",
  },
  en: {
    pageTitle: "Field organization space",
  },
});

export const ORG_COPY = defineCopy("routes/org", {
  ar: {
    ...ORG_COPY_HEAD.ar,
    title: "الجهة الميدانية",
    failed: "تعذّرت قراءة مساحة الجهة",
    failedText: "الملفّات غائبة الآن، وليست فارغة.",
    retry: "أعد المحاولة",
    applyTitle: "طلب اعتماد الجهة",
    registerTitle: "تسجيل جهة ميدانية",
    registerLead:
      "لمكاتب الندوة وشركائها الميدانيين: سجّل بيانات الجهة ووثيقة تسجيلها، وتراجعها الإدارة قبل السماح برفع ملفات الأطفال.",
    lead: "ملفات الأيتام التابعة لجهتك وحالتها.",
    approved: "اعتمدتها الإدارة",
    pendingOrg: "بانتظار اعتماد الإدارة",
    inactive: "غير مفعّلة",
    suspendedWhy: "سبب الإيقاف:",
    newFile: "ملفّ يتيم جديد",
    newFileWhy: "يُفتح رفع الملفّات بعد اعتماد الإدارة للجهة.",
    sent: (code: string) => `أُرسل الملفّ ${code} للمراجعة`,
    emptyH: "لا توجد ملفات بعد",
    emptyP: "ابدأ بملفّ يتيم جديد؛ يقف قيد المراجعة حتى تعتمده الإدارة.",
    pendingEdit: "تعديلٌ ينتظر مراجعة الإدارة، والصفحة العامّة تعرض النسخة المراجَعة.",
    close: "إغلاق",
    fix: "صحّح وأعد التقديم",
    resume: "أكمل المسودّة",
    view: "عرض الملفّ",
    profile: "تفاصيل الملف",
    building: "بناء الأهلية",
    report: "تقرير دوري",
    role: "جهة ميدانية",
    files: "ملفّات الأطفال",
    fMessages: "رسائل تنتظر مراجعتك",
    groups: {
      all: "الكل",
      needs: "تحتاجك",
      review: "عند الإدارة",
      live: "منشورة",
      other: "مؤرشفة",
    } as Record<OrgFileGroup | "all", string>,
    groupsLabel: "ترشيح الملفّات",
    fNeeds: "ملفّات تحتاجك",
    fReview: "ملفّات عند الإدارة",
    fLive: "ملفّات منشورة",
    status: {
      draft: "مسودة",
      submitted: "بانتظار المراجعة",
      under_review: "قيد المراجعة",
      approved: "معتمد",
      rejected: "مرفوض",
      fully_sponsored: "اكتملت الكفالة",
      archived: "مؤرشف",
    } as Record<string, string>,
  },
  en: {
    ...ORG_COPY_HEAD.en,
    title: "Field organization",
    failed: "The organization space could not be read",
    failedText: "The files are missing right now, not empty.",
    retry: "Try again",
    applyTitle: "Organization approval request",
    registerTitle: "Register a field organization",
    registerLead:
      "For the organization's offices and field partners: record the organization's details and its registration document; the admin team reviews them before child files can be uploaded.",
    lead: "Your organization's orphan files and their status.",
    approved: "Approved by the admin team",
    pendingOrg: "Awaiting admin approval",
    inactive: "Not active",
    suspendedWhy: "Reason for the suspension:",
    newFile: "New orphan file",
    newFileWhy: "Uploading files opens once the admin team approves the organization.",
    sent: (code: string) => `File ${code} was sent for review`,
    emptyH: "No files yet",
    emptyP: "Start with a new orphan file; it stays under review until the admin team approves it.",
    pendingEdit: "An edit awaits admin review, and the public page shows the reviewed version.",
    close: "Close",
    fix: "Fix and resubmit",
    resume: "Continue the draft",
    view: "View the file",
    profile: "Profile",
    building: "Capability program",
    report: "Periodic report",
    role: "Field organization",
    files: "Children's files",
    fMessages: "Messages awaiting your review",
    groups: {
      all: "All",
      needs: "Need you",
      review: "With the admin team",
      live: "Published",
      other: "Archived",
    } as Record<OrgFileGroup | "all", string>,
    groupsLabel: "Filter the files",
    fNeeds: "Files that need you",
    fReview: "Files with the admin team",
    fLive: "Published files",
    status: {
      draft: "Draft",
      submitted: "Awaiting review",
      under_review: "Under review",
      approved: "Approved",
      rejected: "Rejected",
      fully_sponsored: "Fully sponsored",
      archived: "Archived",
    } as Record<string, string>,
  },
});

export const Route = createFileRoute("/_authenticated/org")({
  /* مفتوحةٌ لكلّ مسجَّل (UX-03): من لا جهة له يجد هنا نموذج تسجيلها، ودور
     care_org يُمنح مع الطلب في القاعدة. والحارس الحقيقي هناك: لا رفع ملفٍّ
     قبل اعتماد الإدارة. */
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const title = pageTitle(copyOf(ORG_COPY_HEAD, l).pageTitle, true, l);
    const description = brandFor(l).description;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { name: "robots", content: "noindex" },
      ],
    };
  },
  component: OrgPage,
});

function OrgPage() {
  // المسودّة تُحفظ لصاحبها وحده (UX-05).
  const { user } = Route.useRouteContext();
  const c = useCopy(ORG_COPY);
  const fetchWorkspace = useServerFn(getMyOrgWorkspace);
  const fetchKyc = useServerFn(getMyOrgKyc);
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  const [building, setBuilding] = useState<string | null>(null);
  const [profiling, setProfiling] = useState<string | null>(null);
  // ملفٌّ قائم مفتوح من القاعدة: مسودّة تُستأنف، أو مرفوضٌ يُصحَّح، أو مُقدَّمٌ يُقرأ.
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [group, setGroup] = useState<OrgFileGroup | "all">("all");

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["org-workspace"],
    queryFn: () => fetchWorkspace(),
  });

  const {
    data: kyc,
    isLoading: kycLoading,
    isError: kycError,
    refetch: refetchKyc,
  } = useQuery({
    queryKey: ["org-kyc"],
    queryFn: () => fetchKyc(),
  });

  const active =
    Boolean(data?.org) && data?.org?.status !== "pending" && data?.org?.status !== "rejected";
  const inbox = useOrgInbox(active);

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ["org-workspace"] });
    queryClient.invalidateQueries({ queryKey: ["org-kyc"] });
  }

  if (isLoading || kycLoading) {
    return (
      <DashboardShell title={c.title}>
        <PanelSkeleton shape="rows" count={3} />
      </DashboardShell>
    );
  }

  if (isError || kycError) {
    return (
      <DashboardShell title={c.title}>
        <Failed
          title={c.failed}
          text={c.failedText}
          retry={c.retry}
          onRetry={() => {
            void refetch();
            void refetchKyc();
          }}
        />
      </DashboardShell>
    );
  }

  if (!data?.org || data.org.status === "pending" || data.org.status === "rejected") {
    return (
      <DashboardShell
        title={data?.org ? c.applyTitle : c.registerTitle}
        description={c.registerLead}
      >
        <OrgRegistration
          key={kyc?.org_id ?? "new"}
          org={data?.org ?? null}
          kyc={kyc ?? null}
          onChanged={refresh}
        />
      </DashboardShell>
    );
  }

  const org = data.org;
  const count = countOrgFiles(data.orphans);
  // مجموعةٌ فرغت بعد قرارٍ تعود «الكل»: لا شاشة فارغة بسبب مرشّحٍ قديم.
  const filter = group !== "all" && count[group] === 0 ? "all" : group;
  // الملفّ الذي فيه نموذجٌ مفتوح يبقى ظاهراً مهما كان المرشّح، فلا يضيع ما كُتب فيه.
  const busyIds = [openFile, profiling, building, reporting];
  const files = orderOrgFiles(data.orphans).filter(
    (o) => filter === "all" || orgFileGroup(o) === filter || busyIds.includes(o.id),
  );
  const show = (g: OrgFileGroup) => () => {
    setGroup(g);
    jumpTo("org-files");
  };
  const messages = inbox.data?.ok ? inbox.data.messages.length : null;
  const figures: BandFigure[] = [
    {
      label: c.fMessages,
      value: messages === null ? null : String(messages),
      waiting: inbox.isPending,
      dot: "bg-gold",
      ...(messages ? { onClick: () => jumpTo("org-inbox-h") } : {}),
    },
    { label: c.fNeeds, value: String(count.needs), dot: "bg-gold-soft", onClick: show("needs") },
    { label: c.fReview, value: String(count.review), onClick: show("review") },
    { label: c.fLive, value: String(count.live), dot: "bg-shore-thrive", onClick: show("live") },
  ];

  return (
    <DashboardShell
      title={org.name}
      description={c.lead}
      band={{ role: c.role, icon: <HandHeart />, figures }}
    >
      <OrgInbox />
      {org.status === "approved" && (
        <Suspense fallback={<PanelSkeleton shape="block" />}>
          {/* دولة الجهة نفسها: من اعتُمدت قبل بيانات التحقّق لا صفّ لها هناك، فتغيب عملة حسابها */}
          <OrgTransfers country={org.country_code ?? kyc?.kyc?.country_code} />
        </Suspense>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="org-files" className="text-h2 font-bold">
          {c.files}
        </h2>
        <Badge variant={org.status === "approved" ? "default" : "secondary"}>
          {org.status === "approved"
            ? c.approved
            : org.status === "pending"
              ? c.pendingOrg
              : c.inactive}
        </Badge>
        <Button
          className="min-h-11 sm:ms-auto"
          aria-expanded={showForm}
          aria-disabled={org.status !== "approved"}
          aria-describedby={org.status !== "approved" ? "org-newfile-why" : undefined}
          onClick={() => org.status === "approved" && setShowForm((v) => !v)}
        >
          <Plus className="size-4" aria-hidden="true" /> {c.newFile}
        </Button>
        {org.status !== "approved" && (
          <p id="org-newfile-why" className="text-xs text-muted-foreground">
            {c.newFileWhy}
          </p>
        )}
      </div>

      {/* الإشعار لا ينقل السبب، بل يقول إنّه هنا. */}
      {org.status === "suspended" && kyc?.kyc?.decision_note && (
        <p className="mt-3 text-sm" data-suspension-reason>
          <span className="font-semibold">{c.suspendedWhy}</span>{" "}
          <span dir="auto">{kyc.kyc.decision_note}</span>
        </p>
      )}

      {showForm && org.status === "approved" && (
        <div className="mt-6 max-w-3xl">
          <OrphanIntakeForm
            orgId={org.id}
            userId={user.id}
            onDone={(code) => {
              toast.success(c.sent(code));
              setShowForm(false);
              refresh();
            }}
            onCancel={() => {
              setShowForm(false);
              refresh();
            }}
          />
        </div>
      )}

      {data.orphans.length > 1 && (
        <div role="group" aria-label={c.groupsLabel} className="mt-4 flex flex-wrap gap-2">
          {(["all", "needs", "review", "live", "other"] as const)
            .filter((g) => g === "all" || count[g] > 0)
            .map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={filter === g}
                onClick={() => setGroup(g)}
                className={cn(
                  "min-h-11 rounded-full border px-4 text-sm font-semibold transition-[background-color,color,scale] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97]",
                  filter === g
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card hover:bg-secondary",
                )}
              >
                {c.groups[g]}{" "}
                <span className="tabular-nums">{g === "all" ? data.orphans.length : count[g]}</span>
              </button>
            ))}
        </div>
      )}

      <div className="mt-5 space-y-3">
        {data.orphans.length === 0 ? (
          <Quiet title={c.emptyH} text={c.emptyP} />
        ) : (
          files.map((o) => (
            <div
              key={o.id}
              className={cn(
                "rounded-2xl border border-border bg-card p-4 shadow-soft sm:p-5",
                orgFileGroup(o) === "needs" && "border-s-4 border-s-bridge",
              )}
            >
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-[min(100%,16rem)] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold">{o.display_name}</h3>
                    <Badge variant="secondary">{c.status[o.status] ?? o.status}</Badge>
                  </div>
                  <OrgFileFacts file={o} />
                  {((o.pending_fields?.length ?? 0) > 0 || (o.needs_pending_review ?? 0) > 0) && (
                    // التعديل على ملفٍّ منشور لا يُنشر قبل المراجعة، ولا يُسقط الملفّ؛
                    // فتعرف الجهة أنّ ما تراه الصفحة العامّة هو المراجَع.
                    <p className="mt-1 text-xs text-muted-foreground">{c.pendingEdit}</p>
                  )}
                  {o.status === "rejected" && (
                    // الرفض بلا سبب لا يُمكّن الجهة من التصحيح، فالسبب
                    // المُهيكل يُعرض هنا لا في بريد منفصل.
                    <RejectionLine code={o.rejection_code} reason={o.rejection_reason} />
                  )}
                </div>

                {/* المسودّة والمرفوض يُفتحان للإكمال أو التصحيح وإعادة التقديم،
                    والمُقدَّم وقيد المراجعة للقراءة (UX-04). */}
                {(o.status === "draft" || o.status === "rejected") && org.status === "approved" && (
                  <Button
                    className="min-h-11"
                    variant={o.status === "rejected" ? "default" : "outline"}
                    aria-expanded={openFile === o.id}
                    onClick={() => setOpenFile(openFile === o.id ? null : o.id)}
                  >
                    <PencilLine className="size-4" aria-hidden="true" />
                    {openFile === o.id ? c.close : o.status === "rejected" ? c.fix : c.resume}
                  </Button>
                )}
                {(o.status === "submitted" || o.status === "under_review") && (
                  <Button
                    className="min-h-11"
                    variant="outline"
                    aria-expanded={openFile === o.id}
                    onClick={() => setOpenFile(openFile === o.id ? null : o.id)}
                  >
                    <Eye className="size-4" aria-hidden="true" />
                    {openFile === o.id ? c.close : c.view}
                  </Button>
                )}

                {/* التقرير الدوري متاح على الملفات المنشورة وحدها: ملفّ
                  لم يُعتمد بعدُ لا كافل له ينتظر خبراً. */}
                {(o.status === "approved" || o.status === "fully_sponsored") && (
                  <>
                    <Button
                      className="min-h-11"
                      variant="outline"
                      aria-expanded={profiling === o.id}
                      onClick={() => setProfiling(profiling === o.id ? null : o.id)}
                    >
                      <UserRound className="size-4" aria-hidden="true" />
                      {profiling === o.id ? c.close : c.profile}
                    </Button>
                    <Button
                      className="min-h-11"
                      variant="outline"
                      aria-expanded={building === o.id}
                      onClick={() => setBuilding(building === o.id ? null : o.id)}
                    >
                      <GraduationCap className="size-4" aria-hidden="true" />
                      {building === o.id ? c.close : c.building}
                    </Button>
                    <Button
                      className="min-h-11"
                      variant="outline"
                      aria-expanded={reporting === o.id}
                      onClick={() => setReporting(reporting === o.id ? null : o.id)}
                    >
                      <FileText className="size-4" aria-hidden="true" />
                      {reporting === o.id ? c.close : c.report}
                    </Button>
                  </>
                )}
              </div>

              <ReviewNotes notes={o.review_notes} />

              {/* تمام البروفايل في الصفّ نفسه: الجهة تعرف ما ينقص دون أن تفتح شيئاً. */}
              {(o.status === "approved" || o.status === "fully_sponsored") && (
                <OrgCompleteness orphanId={o.id} />
              )}

              {openFile === o.id && (
                <div className="mt-4">
                  <OrphanIntakeForm
                    orgId={org.id}
                    userId={user.id}
                    orphanId={o.id}
                    onDone={(code) => {
                      toast.success(c.sent(code));
                      setOpenFile(null);
                      refresh();
                    }}
                    onCancel={() => {
                      setOpenFile(null);
                      refresh();
                    }}
                  />
                </div>
              )}

              {profiling === o.id && (
                <OrphanProfilePanel orphanId={o.id} orphanName={o.display_name} />
              )}

              {building === o.id && <QualificationManager orphanId={o.id} />}

              {reporting === o.id && (
                <ReportForm
                  orphanId={o.id}
                  onDone={() => setReporting(null)}
                  onCancel={() => setReporting(null)}
                />
              )}
            </div>
          ))
        )}
      </div>
      <OrgPledges orgId={org.id} />
    </DashboardShell>
  );
}

/** النقاط الستّ وأسماء الناقص — من `orphan_profile_completeness` (للدائرة وحدها). */
function OrgCompleteness({ orphanId }: { orphanId: string }) {
  const fetchCompleteness = useServerFn(getProfileCompleteness);
  const { data } = useQuery({
    queryKey: ["profile-completeness", orphanId],
    queryFn: () => fetchCompleteness({ data: { orphanId } }),
  });
  const c = data?.completeness;
  if (!c) return null;
  return <OrgCompletenessLine filled={c.filled} missing={c.missing} />;
}
