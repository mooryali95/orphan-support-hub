import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useId, useState } from "react";
import { toast } from "sonner";
import { Check, ExternalLink, Loader2, X } from "lucide-react";

import { AccessDecision } from "@/components/protection/AccessDecision";
import { contextFields } from "@/components/admin/decisions/context-fields";
import { PanelState } from "@/components/admin/PanelState";
import { CLOSES_ITSELF, MONEY_ISSUE_COPY } from "@/components/admin/decisions/money-issues";
import { TODAY_COPY } from "@/components/admin/today/copy";
import { inboxLine, inboxTitle } from "@/components/admin/today/inbox-line";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { openPrivateFile } from "@/hooks/usePrivateFile";
import { reviewOrganization } from "@/lib/admin.functions";
import { ORG_DOC_LABELS, ORG_MISSING_LABELS, type OrgDocKind } from "@/lib/org.functions";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { reviewProgressReport } from "@/lib/impact.functions";
import {
  decideCircleRole,
  getDecisionContext,
  getMoneyIssueKind,
  markDisputeWon,
  reviewOfficeReport,
  resolveMoneyIssue,
  reviewOrphanEdit,
  setPledgeStatus,
  type InboxItem,
} from "@/lib/inbox.functions";
import { useCopy, useLocale } from "@/lib/locale";
import { listAccessRequests } from "@/lib/protection.functions";
import { setDonorEntityStatus } from "@/lib/workspaces.functions";

/** لبند التحويل البنكي وحده */
const TransferReconcile = lazy(() =>
  import("@/components/admin/TransferReconcile").then((m) => ({ default: m.TransferReconcile })),
);

/** لبند «كفالة محتجزة منذ أكثر من شهر» وحده */
const ChargeHoldDecision = lazy(() =>
  import("@/components/admin/decisions/ChargeHoldDecision").then((m) => ({
    default: m.ChargeHoldDecision,
  })),
);

/** لمبلغٍ وُعد صاحبه بردّه: من لوحة المزوّد، أو بتحويلٍ بنكي */
const BankRefundDecision = lazy(() =>
  import("@/components/admin/decisions/BankRefundDecision").then((m) => ({
    default: m.BankRefundDecision,
  })),
);

const FIELD_LABELS: Record<string, string> = {
  name: "الاسم",
  code: "الرمز",
  title: "العنوان",
  body: "التفاصيل",
  summary: "الملخّص",
  period: "الفترة",
  education_note: "التعليم",
  living_note: "المعيشة",
  health_note: "الصحّة",
  city: "المدينة",
  region: "المنطقة",
  country_code: "الدولة",
  license_number: "رقم الترخيص",
  contact_email: "بريد التواصل",
  contact_phone: "هاتف التواصل",
  about: "نبذة",
  entity_type: "الصفة",
  country: "البلد",
  members: "الأعضاء",
  office: "المكتب",
  metrics: "المؤشّرات",
  attachments_count: "المرفقات",
  kind: "النوع",
  target_type: "الهدف",
  amount: "المبلغ",
  currency: "العملة",
  note: "ملاحظة",
  status: "الحالة",
  created_at: "أُنشئ",
  story: "القصّة",
  need: "الاحتياج",
  role: "الدور",
  person_name: "صاحب الدور",
  expires_at: "ينقضي",
  proposed: "المقترح",
  published: "المنشور الآن",
  needs_text: "نصوص الاحتياج",
  via: "القناة",
  person_email: "بريده",
  person_contact: "التواصل",
  program: "البرنامج",
  org: "الجهة",
  assigned_by_email: "أسنده",
  legal_name: "الاسم القانوني",
  registration_number: "رقم التسجيل",
  address: "العنوان",
  legal_rep_name: "الممثّل القانوني",
  legal_rep_title: "صفته",
  kyc_email: "بريد التحقّق",
  kyc_phone: "هاتف التحقّق",
  owner_email: "حساب مقدّم الطلب",
  decision_note: "آخر قرار",
};

/** القرار في بندٍ واحدٍ من «اليوم»، في لوحه الجانبي ومعه سياقه كاملاً. */
export function DecisionPanel({ item, onDone }: { item: InboxItem; onDone: () => void }) {
  const locale = useLocale();
  const { kinds } = useCopy(TODAY_COPY);
  const qc = useQueryClient();
  const fetchContext = useServerFn(getDecisionContext);
  const fetchAccess = useServerFn(listAccessRequests);
  const org = useServerFn(reviewOrganization);
  const donor = useServerFn(setDonorEntityStatus);
  const report = useServerFn(reviewProgressReport);
  const office = useServerFn(reviewOfficeReport);
  const pledge = useServerFn(setPledgeStatus);
  const circle = useServerFn(decideCircleRole);
  const edit = useServerFn(reviewOrphanEdit);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: raw } = useQuery({
    queryKey: ["decision-context", item.kind, item.id],
    queryFn: () => fetchContext({ data: { kind: item.kind, id: item.id } }),
    enabled: item.kind !== "access" && item.kind !== "transfer" && item.kind !== "money_issue",
  });
  const ctx = raw ? (JSON.parse(raw) as Record<string, unknown> | null) : null;
  const { data: access } = useQuery({
    queryKey: ["access-requests", "pending"],
    queryFn: () => fetchAccess({ data: { status: "pending" } }),
    enabled: item.kind === "access",
  });
  const accessRow = access?.requests.find((r) => r.id === item.id);

  const orgMissing =
    item.kind === "org" && ctx && Array.isArray(ctx["missing"]) ? (ctx["missing"] as string[]) : [];

  async function decide(approve: boolean) {
    // الجهة المرفوضة تُصحّح ما يُقال لها؛ والقاعدة ترفض الرفض بلا سبب.
    if (item.kind === "org" && !approve && note.trim().length < 3) {
      toast.error("اكتب سبب الإعادة لتعرف الجهة ما تُصحّح");
      return;
    }
    setBusy(true);
    const n = note.trim() || undefined;
    const res =
      item.kind === "org"
        ? await org({
            data: { id: item.id, decision: approve ? "approved" : "rejected", reason: n },
          })
        : item.kind === "donor"
          ? await donor({ data: { entityId: item.id, status: approve ? "approved" : "suspended" } })
          : item.kind === "progress_report"
            ? await report({
                data: { id: item.id, decision: approve ? "approved" : "rejected", note: n },
              })
            : item.kind === "office_report"
              ? await office({ data: { id: item.id, publish: approve } })
              : item.kind === "pledge"
                ? await pledge({ data: { id: item.id, status: approve ? "active" : "cancelled" } })
                : item.kind === "circle_role" || item.kind === "circle_role_renewal"
                  ? await circle({ data: { id: item.id, approve, note: n } })
                  : item.kind === "orphan_edit"
                    ? await edit({ data: { id: item.id, approve, note: n } })
                    : // نوعٌ لا قرار له هنا: لا يُمرَّر إلى إجراءٍ آخر بالخطأ.
                      { ok: false as const };
    setBusy(false);
    if (!res.ok) {
      toast.error("تعذّر تنفيذ القرار");
      return;
    }
    toast.success(approve ? "اعتُمد" : "رُفض");
    await qc.invalidateQueries({ queryKey: ["decision-inbox"] });
    await qc.invalidateQueries({ queryKey: ["admin-overview"] });
    onDone();
  }

  const approveLabel: Partial<Record<InboxItem["kind"], string>> = {
    office_report: "نشر",
    pledge: "فتح التعهّد (وصل المال)",
    circle_role: "اعتماد لسنة",
    circle_role_renewal: "تجديد لسنة",
    orphan_edit: "نشر التعديل",
  };

  return (
    <>
      {/* علامة الإغلاق في اليمين دائماً (`right-4`)، وهو أوّل السطر العربي: لا يمرّ الاسم تحتها */}
      <SheetHeader className="pr-10 text-start">
        <SheetTitle>{inboxTitle(item.kind, item.title, locale)}</SheetTitle>
        <SheetDescription>
          {kinds[item.kind]} · {formatDate(item.created_at, locale)}
        </SheetDescription>
      </SheetHeader>

      {item.kind === "money_issue" ? (
        <MoneyIssueDecision item={item} onDone={onDone} />
      ) : item.kind === "transfer" ? (
        // التحويل لا يُعتمد بزرّ: يُطابَق بما وصل (UX-15).
        <div className="mt-6">
          <Suspense fallback={<Skeleton className="h-40 rounded-xl" />}>
            <TransferReconcile sponsorshipId={item.id} onDone={onDone} />
          </Suspense>
        </div>
      ) : item.kind === "access" ? (
        accessRow ? (
          <div className="mt-6">
            <p className="whitespace-pre-line rounded-xl bg-secondary/60 p-3 text-sm leading-7">
              {accessRow.reason}
            </p>
            <AccessDecision row={accessRow} mode="pending" days={180} onDecided={onDone} />
          </div>
        ) : (
          <Loader2 className="mx-auto mt-10 size-5 animate-spin text-muted-foreground" />
        )
      ) : (
        <div className="mt-6 space-y-4">
          <dl className="space-y-2 rounded-xl border border-border p-4 text-sm">
            {ctx &&
              contextFields(ctx, FIELD_LABELS, locale)
                .slice(0, item.kind === "org" ? 24 : 14)
                .map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[8rem_1fr] gap-2">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="whitespace-pre-line break-words" dir="auto">
                      {value}
                    </dd>
                  </div>
                ))}
          </dl>
          {item.kind === "org" && ctx && (
            <OrgEvidence
              documents={(ctx["documents"] as OrgDoc[] | undefined) ?? []}
              missing={orgMissing}
            />
          )}
          <Textarea
            rows={2}
            aria-label="ملاحظة القرار"
            placeholder={
              item.kind === "org"
                ? "سبب الإعادة (إلزامي عند الرفض)"
                : item.kind === "orphan_edit"
                  ? "ملاحظة تقرؤها الجهة في مساحتها (اختياري)"
                  : "ملاحظة القرار (اختياري)"
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || orgMissing.length > 0} onClick={() => decide(true)}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              {approveLabel[item.kind] ?? "اعتماد"}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => decide(false)}>
              <X className="size-4" /> {item.kind === "office_report" ? "إعادة مسودّة" : "رفض"}
            </Button>
          </div>
          {item.kind === "office_report" && (
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <ExternalLink className="size-3" /> صور التقرير في خزنة المكتب الخاصّة ولا تُعرض هنا.
            </p>
          )}
        </div>
      )}
    </>
  );
}

type OrgDoc = { id: string; kind: OrgDocKind; file_name: string | null; storage_path: string };

/** وثائق التحقّق وما ينقص: لا يُعتمد طلبٌ لم تُفتح وثيقته (PRD-16). */
function OrgEvidence({ documents, missing }: { documents: OrgDoc[]; missing: string[] }) {
  return (
    <div className="space-y-3 rounded-xl border border-border p-4 text-sm">
      <h3 className="text-xs font-bold text-muted-foreground">وثائق التحقّق</h3>
      {documents.length === 0 ? (
        <p className="text-xs text-muted-foreground">لم تُرفع وثيقة بعد.</p>
      ) : (
        <ul className="space-y-1">
          {documents.map((d) => (
            <li key={d.id} className="flex items-center gap-2">
              <span className="flex-1">
                {ORG_DOC_LABELS[d.kind] ?? d.kind}
                <span className="ms-2 text-xs text-muted-foreground" dir="auto">
                  {d.file_name}
                </span>
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (!(await openPrivateFile("org-documents", d.storage_path)))
                    toast.error("تعذّر فتح الوثيقة");
                }}
              >
                <ExternalLink className="size-3" aria-hidden="true" /> فتح
              </Button>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <p role="note" className="text-xs font-semibold text-bridge-ink">
          لا يُعتمد قبل: {missing.map((m) => ORG_MISSING_LABELS[m] ?? m).join("، ")}
        </p>
      )}
    </div>
  );
}

/**
 * بندٌ ماليّ: لا «اعتماد» ولا «رفض» — يُعالَج خارج الصندوق (ردٌّ لدى المزوّد،
 * إلغاءٌ من لوحته، تحقّقٌ من توقّف التحصيل) ثم يُغلق بملاحظةٍ تقول ما فُعل.
 */
function MoneyIssueDecision({ item, onDone }: { item: InboxItem; onDone: () => void }) {
  const c = useCopy(MONEY_ISSUE_COPY);
  const locale = useLocale();
  const id = useId();
  const resolve = useServerFn(resolveMoneyIssue);
  const disputeWon = useServerFn(markDisputeWon);
  const issueKind = useServerFn(getMoneyIssueKind);
  // نوعُه يُقرأ من جديد حين يتغيّر البند، فلا يُعرض زرُّ حالٍ مضت.
  const {
    data: kind,
    isPending,
    isError,
    refetch,
    isPlaceholderData: rereading,
  } = useQuery({
    queryKey: ["money-issue-kind", item.id, item.view ?? ""],
    queryFn: () => issueKind({ data: { id: item.id } }),
    placeholderData: (last, query) => (query?.queryKey[1] === item.id ? last : undefined),
  });
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const act = async (won: boolean) => {
    setBusy(true);
    setProblem(null);
    const data = { id: item.id, note: note.trim(), ...(item.view && { view: item.view }) };
    const res = await (won ? disputeWon({ data }) : resolve({ data })).catch(() => null);
    // تغيّر البند والورقة مفتوحة: يُقرأ من جديد، فيقرّر القارئ على ما يراه الآن لا على ما كان.
    if (res?.error === "stale_view") await qc.invalidateQueries({ queryKey: ["decision-inbox"] });
    const unread =
      res?.error === "stale_view" &&
      qc.getQueryCache().find({ queryKey: ["decision-inbox"] })?.state.status === "error";
    setBusy(false);
    if (!res?.ok) {
      const moved =
        res &&
        { stale_view: unread ? c.staleUnread : c.stale, gone: c.gone, changed: c.changed }[
          res.error as "gone"
        ];
      return setProblem(moved ?? (won ? c.wonFailed : c.closeFailed));
    }
    toast.success(won ? c.wonSaved : c.closed);
    await qc.invalidateQueries({ queryKey: ["decision-inbox"] });
    onDone();
  };
  // قبل أن يُعرف نوعه لا يُعرض زرٌّ قد لا يصحّ له.
  if (isPending) return <Skeleton className="mt-6 h-40 rounded-xl" />;
  if (isError || kind === null)
    return (
      <div className="mt-6">
        <PanelState pending={false} failed onRetry={() => void refetch()} empty={false}>
          {null}
        </PanelState>
      </div>
    );
  // لوحاهما يقولان المبلغ وأشهره بأنفسهما، فلا يُعاد سطر القائمة فوقهما.
  if (kind === "charge_held_month" || kind === "refund_due")
    return (
      <div className="mt-6">
        <Suspense fallback={<Skeleton className="h-40 rounded-xl" />}>
          {kind === "refund_due" ? (
            <BankRefundDecision issueId={item.id} onDone={onDone} />
          ) : (
            <ChargeHoldDecision issueId={item.id} onDone={onDone} />
          )}
        </Suspense>
      </div>
    );
  const disputed = kind === "payment_disputed" || kind === "refund_twice_disputed";
  const before = item.closed;
  const ready = !busy && !rereading && note.trim().length >= 3;
  const spinner = busy ? (
    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
  ) : (
    <Check className="size-4" aria-hidden="true" />
  );
  return (
    <div className="mt-6 space-y-4">
      <p className="rounded-xl bg-secondary/60 p-3 text-sm leading-7 break-words">
        {inboxLine(item.kind, item.subtitle, locale)}
      </p>
      <p className="text-small leading-7 text-muted-foreground">
        {c.help[kind ?? ""] ?? c.unknown}
      </p>
      {before && (
        <p className="text-small leading-7 break-words" data-closed-before>
          {before.amount && before.currency
            ? c.closedAt(
                formatDate(before.at, locale),
                formatMoneyPaid(before.amount, before.currency, locale),
              )
            : c.closedOn(formatDate(before.at, locale))}{" "}
          <bdi>{before.note}</bdi>
        </p>
      )}
      {!CLOSES_ITSELF.has(kind ?? "") && (
        <>
          <div>
            <Label htmlFor={`${id}-done`}>{c.done}</Label>
            <Textarea
              id={`${id}-done`}
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-describedby={`${id}-hint`}
              className="mt-1.5"
            />
            <p id={`${id}-hint`} className="mt-1 text-caption text-muted-foreground">
              {c.doneHint}
            </p>
          </div>
          <div role="alert" className="text-small text-destructive empty:hidden">
            {problem}
          </div>
          <div className="flex flex-wrap gap-2">
            {disputed && (
              <Button className="min-h-11" disabled={!ready} onClick={() => act(true)}>
                {spinner}
                {c.won}
              </Button>
            )}
            <Button
              variant={disputed ? "outline" : "default"}
              className="min-h-11"
              disabled={!ready}
              onClick={() => act(false)}
            >
              {spinner}
              {disputed ? c.lost : c.close}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
