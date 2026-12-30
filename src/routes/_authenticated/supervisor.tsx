import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  HeartHandshake,
  Loader2,
  Ruler,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";

import { DashboardShell } from "@/components/DashboardShell";
import { PanelSkeleton } from "@/components/admin/PanelState";
import { Failed } from "@/components/admin/overview/parts";
import type { BandFigure } from "@/components/kit/RoleBand";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TraitAssessmentForm } from "@/components/qualification/TraitAssessmentForm";
import { UnitProgressPanel } from "@/components/qualification/UnitProgressPanel";
import { QUALIFICATION_JOURNEY } from "@/lib/qualification.functions";
import { getEnrollmentDetail } from "@/lib/qualification-ops.functions";
import {
  getMySupervisedEnrollments,
  getMySupervisorProfile,
  getSupervisorToday,
  LEVEL_LABELS,
  TASK_LABELS,
  type SupervisorTask,
} from "@/lib/supervisor.functions";
import type { SupervisedEnrollment } from "@/integrations/supabase/types.extra";
import { formatDate, isolate } from "@/lib/format";
import { readLang, saveLang, t, type Lang } from "@/lib/i18n";
import { jumpTo } from "@/lib/jump-to";
import { cn } from "@/lib/utils";
import { pageTitle } from "@/config/brand";
import { Name } from "@/components/kit/Name";

const TITLE = pageTitle("لوحة المشرف", false);

export const Route = createFileRoute("/_authenticated/supervisor")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: "المستفيدون المُسنَدون إليك ومراحلهم." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SupervisorPage,
});

function SupervisorPage() {
  const fetchProfile = useServerFn(getMySupervisorProfile);
  const fetchList = useServerFn(getMySupervisedEnrollments);

  const {
    data: profileRes,
    isPending: profileLoading,
    isError: profileError,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: ["supervisor-profile"],
    queryFn: () => fetchProfile(),
  });
  const {
    data: listRes,
    isPending: listLoading,
    isError: listError,
    refetch: refetchList,
  } = useQuery({
    queryKey: ["supervised"],
    queryFn: () => fetchList(),
  });

  const profile = profileRes?.profile ?? null;
  const fetchToday = useServerFn(getSupervisorToday);
  // «اليوم» يُقرأ هنا مرّةً واحدة: يعدّه رأس اللوحة وتعرضه القائمة.
  const today = useQuery({
    queryKey: ["supervisor-today"],
    queryFn: () => fetchToday(),
    enabled: Boolean(profile),
  });
  // بطاقةٌ مفتوحة واحدة: الورش والقياس تُفتح لمن يعمل عليه المشرف الآن، لا للجميع معاً.
  const [open, setOpen] = useState<string | null>(null);

  if (profileLoading || listLoading) {
    return (
      <DashboardShell title="لوحة المشرف">
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      </DashboardShell>
    );
  }

  // تعذّر القراءة لا يُقرأ «لستَ مشرفاً» ولا «لم تُسنَد إليك ملفات».
  if (profileError || listError || profileRes?.ok === false || listRes?.ok === false) {
    return (
      <DashboardShell title="لوحة المشرف">
        <Failed
          title="تعذّرت قراءة لوحة الإشراف"
          text="ملفّات من تُشرف عليهم غائبة الآن، وليست فارغة."
          retry="أعد المحاولة"
          onRetry={() => {
            void refetchProfile();
            void refetchList();
          }}
        />
      </DashboardShell>
    );
  }

  const list = listRes?.enrollments ?? [];

  // من ليس مشرفاً لا يُترك أمام شاشةٍ فارغة بلا تفسير.
  if (!profile) {
    return (
      <DashboardShell title="لوحة المشرف">
        <div className="max-w-xl rounded-2xl border border-border bg-card p-8 text-center">
          <ShieldCheck className="mx-auto size-9 text-muted-foreground" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-bold">لستَ مشرفاً معتمَداً بعد</h2>
          <p className="mt-3 text-sm leading-8 text-muted-foreground">
            الإشراف على بناء الأهلية يحتاج اعتماداً من الإدارة — لا من الجهة الميدانية. وبعد
            الاعتماد تُسنِد إليك الجهةُ مستفيديها، فيظهرون هنا.
          </p>
          {/* طريقٌ لا بابٌ مغلق (UX-16): الاعتماد يبدأ من جهةٍ ميدانية معتمدة
              ترشّحك، والإدارة تعتمدك ببريد حسابك هذا. */}
          <p className="mt-3 text-sm leading-8 text-muted-foreground">
            لتصير مشرفاً: اطلب من الجهة الميدانية التي تعمل معها أن ترشّحك للإدارة ببريد حسابك هذا،
            فتعتمدك الإدارة من لوحتها ويظهر لك باب «الإشراف».
          </p>
          <Button asChild variant="outline" className="mt-6">
            <Link to="/workspaces">العودة إلى بواباتي</Link>
          </Button>
        </div>
      </DashboardShell>
    );
  }

  const awaiting = list.reduce((sum, e) => sum + e.units_awaiting, 0);
  const figures: BandFigure[] = [
    {
      label: "ينتظرك اليوم",
      value: today.data ? String(today.data.length) : null,
      waiting: today.isPending,
      dot: "bg-gold",
      onClick: () => jumpTo("today"),
    },
    {
      label: "جلسات تنتظر تقويمك",
      value: String(awaiting),
      dot: "bg-gold-soft",
      onClick: () => jumpTo("beneficiaries"),
    },
    {
      label: "مستفيدون في إشرافك",
      value: String(list.length),
      onClick: () => jumpTo("beneficiaries"),
    },
    {
      label: "مؤشّر استقلالك",
      value: `${profile.independence_index}%`,
      dot: profile.independent ? "bg-shore-thrive" : "bg-gold-soft",
      onClick: () => jumpTo("my-standing"),
    },
  ];
  // من له مستفيدٌ واحد يجد بطاقته مفتوحة: لا خيار يُطلب منه.
  const only = list.length === 1 ? list[0]!.enrollment_id : null;
  const shown = open ?? only;

  return (
    <DashboardShell
      title="لوحة المشرف"
      description="المستفيدون المُسنَدون إليك، ومرحلة كلٍّ منهم في بناء الأهلية."
      band={{ role: "الإشراف", icon: <HeartHandshake />, figures }}
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
        <div className="min-w-0">
          <TodayList
            tasks={today.data}
            failed={today.isError}
            onRetry={() => void today.refetch()}
            canOpen={(id) => list.some((e) => e.enrollment_id === id)}
            onOpen={(id) => {
              setOpen(id);
              // بعد أن تُرسم البطاقة مفتوحة
              requestAnimationFrame(() => jumpTo(`child-${id}`));
            }}
          />

          <section className="mt-8" aria-labelledby="beneficiaries">
            <h2 id="beneficiaries" className="text-lg font-bold">
              المستفيدون ({list.length})
            </h2>

            {list.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                لم تُسنَد إليك ملفات بعد. تُسنِدها جهةُ الرعاية من لوحتها.
              </p>
            ) : (
              <ul className="mt-3 space-y-3">
                {list.map((e) => (
                  <BeneficiaryCard
                    key={e.enrollment_id}
                    row={e}
                    open={shown === e.enrollment_id}
                    onToggle={() => setOpen(shown === e.enrollment_id ? "" : e.enrollment_id)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* أهليّته هو — والرقم هنا يراه صاحبه، فهو أهليّته لا حكمٌ عليه */}
        <section
          className="rounded-2xl border border-border bg-card p-5 shadow-soft"
          aria-labelledby="my-standing"
        >
          <h2 id="my-standing" className="text-lg font-bold">
            أهليّتي
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">المستوى: {LEVEL_LABELS[profile.level]}</Badge>
            <Badge variant={profile.independent ? "default" : "secondary"}>
              مؤشّر الاستقلال: {profile.independence_index}٪
            </Badge>
            {profile.certified_at && (
              <span className="text-xs text-muted-foreground">
                اعتُمد في {formatDate(profile.certified_at)}
              </span>
            )}
          </div>
          {!profile.independent && (
            <p
              role="status"
              className="mt-3 flex items-start gap-2 rounded-xl bg-bridge-bright/12 p-3 text-xs leading-6 text-bridge-ink"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                الاستقلالية تُعقد عند {profile.threshold}٪. وحتى تبلغها يبقى إشرافك مقروناً بمتابعةٍ
                من الإدارة — وهذا طورٌ في التأهيل لا حكمٌ على الكفاءة.
              </span>
            </p>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}

/** بطاقة المستفيد: حاله ومرحلته وما يلزمه ظاهرةٌ دائماً، والورش والقياس خلف زرٍّ واحد. */
function BeneficiaryCard({
  row,
  open,
  onToggle,
}: {
  row: SupervisedEnrollment;
  open: boolean;
  onToggle: () => void;
}) {
  const queryClient = useQueryClient();
  const fetchDetail = useServerFn(getEnrollmentDetail);

  const { data } = useQuery({
    queryKey: ["enrollment", row.enrollment_id],
    queryFn: () => fetchDetail({ data: { enrollmentId: row.enrollment_id } }),
    enabled: open,
  });

  const idx = QUALIFICATION_JOURNEY.findIndex((s) => s.stage === row.stage);
  const stage = QUALIFICATION_JOURNEY[idx];

  // ما ينتظر فعلاً منه — لا قائمة أعمال عامّة بل ما يلزم هذا الملفّ الآن.
  const pending: string[] = [];
  if (!row.has_consent) pending.push("بانتظار توثيق إذن الولي من الجهة");
  if (!row.has_baseline) pending.push("لم يُسجَّل قياس أوّلي بعد");
  if (row.units_awaiting > 0) pending.push(`${row.units_awaiting} جلسة سُلّمت وتنتظر تقويمك`);
  if (row.stage === "measurement" && !row.has_final) pending.push("القياس الختامي مستحقّ");
  if (row.stage === "measurement" && row.units_accepted < row.units_total)
    pending.push(
      `${row.units_total - row.units_accepted} جلسة لم تُقبل بعد — ولا تُعلَن الأهلية دونها`,
    );

  return (
    <li
      className={cn(
        "rounded-2xl border border-border bg-card p-4 shadow-soft sm:p-5",
        pending.length > 0 && "border-s-4 border-s-bridge",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id={`child-${row.enrollment_id}`}
              className="font-bold focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Name>{row.orphan_name}</Name>
            </h3>
            <Badge variant="secondary">{row.orphan_code}</Badge>
            <Badge>{stage?.label ?? row.stage}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {row.program} — أُسند إليك في {formatDate(row.since)}
          </p>
        </div>
        <Button asChild variant="outline" className="min-h-11">
          <Link to="/orphans/$orphanId" params={{ orphanId: row.orphan_id }}>
            الملفّ العام
            <ArrowLeft className="ltr:-scale-x-100 size-4" aria-hidden="true" />
          </Link>
        </Button>
      </div>

      {/* شريط الرحلة — ست نقاط لا نصّ طويل */}
      <ol className="mt-4 flex items-center gap-1" aria-label={`مرحلة ${isolate(row.orphan_name)}`}>
        {QUALIFICATION_JOURNEY.map((s, i) => (
          <li key={s.stage} className="flex-1" aria-current={i === idx ? "step" : undefined}>
            <span
              className={`block h-1.5 rounded-full ${i <= idx ? "bg-shore-thrive" : "bg-border"}`}
              title={s.label}
            />
            <span
              className={cn(
                "mt-1 block text-xs",
                i === idx ? "font-bold text-foreground" : "text-muted-foreground",
              )}
            >
              {s.label}
            </span>
          </li>
        ))}
      </ol>

      {pending.length > 0 && (
        <ul className="mt-4 space-y-1">
          {pending.map((p) => (
            <li key={p} className="flex items-start gap-2 text-xs leading-6 text-bridge-ink">
              <TriangleAlert className="mt-1 size-3.5 shrink-0" aria-hidden="true" />
              {p}
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        aria-expanded={open}
        aria-controls={`work-${row.enrollment_id}`}
        aria-label={`الورش والقياس: ${isolate(row.orphan_name)}`}
        onClick={onToggle}
        className="mt-4 flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-secondary/60 px-4 py-2 text-start text-sm transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="font-bold">الورش والقياس</span>
        <span className="flex-1 text-xs text-muted-foreground tabular-nums">
          {row.units_total > 0
            ? `الجلسات المقبولة: ${row.units_accepted} من ${row.units_total}`
            : "لا جلسات في هذا البرنامج"}
        </span>
        <ChevronDown
          className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      <div id={`work-${row.enrollment_id}`} hidden={!open}>
        {open && (
          <>
            <div className="mt-4">
              <UnitProgressPanel
                enrollmentId={row.enrollment_id}
                onDone={() => {
                  void queryClient.invalidateQueries({ queryKey: ["supervised"] });
                }}
              />
            </div>

            <div className="mt-4 border-t border-border pt-4">
              <TraitAssessmentForm
                enrollmentId={row.enrollment_id}
                assessments={data?.detail?.assessments ?? []}
                onDone={() => {
                  void queryClient.invalidateQueries({ queryKey: ["supervised"] });
                  void queryClient.invalidateQueries({
                    queryKey: ["enrollment", row.enrollment_id],
                  });
                }}
              />
            </div>
          </>
        )}
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Ruler className="size-3" aria-hidden="true" />
        القياس حكمٌ على طفل: يُكتب من هنا وحده، ولا يُعرض على الكافل.
      </p>
    </li>
  );
}

/**
 * «اليوم»: ما ينتظرك قبل أي شيء، بأولويته والأقدم أولاً. كلّ سطرٍ يفتح بطاقة صاحبه وينقلك إليها،
 * والتحميل هيكلٌ والتعذّر يُقال، فلا يُقرأ أحدهما «لا شيء ينتظرك».
 */
function TodayList({
  tasks,
  failed,
  onRetry,
  canOpen,
  onOpen,
}: {
  tasks: SupervisorTask[] | undefined;
  failed: boolean;
  onRetry: () => void;
  canOpen: (enrollmentId: string) => boolean;
  onOpen: (enrollmentId: string) => void;
}) {
  const [lang, setLang] = useState<Lang>("ar");
  useEffect(() => setLang(readLang()), []);
  return (
    <section aria-labelledby="today">
      <div className="flex items-center justify-between gap-2">
        <h2 id="today" className="text-lg font-bold">
          {t("today", lang)}
          {tasks ? ` (${tasks.length})` : ""}
        </h2>
        <button
          type="button"
          className="min-h-11 rounded-lg px-3 text-sm font-semibold underline underline-offset-4"
          onClick={() => {
            const next = lang === "ar" ? "sq" : "ar";
            setLang(next);
            saveLang(next);
          }}
        >
          {lang === "ar" ? "Shqip" : "العربية"}
        </button>
      </div>
      {failed ? (
        <Failed
          title="تعذّرت قراءة ما ينتظرك اليوم"
          text="قد تنتظرك مهامّ لا تظهر الآن."
          retry="أعد المحاولة"
          onRetry={onRetry}
        />
      ) : !tasks ? (
        <PanelSkeleton shape="rows" count={3} />
      ) : tasks.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          {t("nothingToday", lang)}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          {tasks.map((task, i) => {
            const body = (
              <>
                <span
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    task.priority === 1 ? "bg-primary" : "bg-bridge",
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">
                    <Name>{task.orphan}</Name>
                  </span>
                  <span className="block text-xs leading-6 text-muted-foreground">
                    {lang === "ar" ? TASK_LABELS[task.task] : t(`task_${task.task}`, lang)}
                    {task.detail && <> · {task.detail}</>}
                  </span>
                </span>
                {task.since && (
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatDate(task.since)}
                  </span>
                )}
              </>
            );
            const row = "flex w-full items-center gap-3 px-4 py-3 text-start";
            return (
              <li key={`${task.task}-${task.enrollment_id}-${i}`}>
                {canOpen(task.enrollment_id) ? (
                  <button
                    type="button"
                    onClick={() => onOpen(task.enrollment_id)}
                    className={cn(
                      row,
                      "transition-colors hover:bg-secondary/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                    )}
                  >
                    {body}
                    <ChevronLeft
                      className="size-4 shrink-0 text-muted-foreground ltr:-scale-x-100"
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <div className={row}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
