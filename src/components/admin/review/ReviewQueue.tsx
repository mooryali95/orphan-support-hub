import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DemoCode } from "@/components/DemoCode";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { FourEyesNote } from "@/components/admin/FourEyesNote";
import { SOURCES_COPY } from "@/components/admin/data/sources-copy";
import { V } from "@/components/admin/data/sources/shared";
import { useWorkErr } from "@/components/admin/data/work-errors";
import { Button } from "@/components/ui/button";
import { DirIcon } from "@/components/ui/dir-icon";
import { PanelState } from "@/components/ui/panel-state";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StateChip } from "@/components/ui/state-chip";
import { Textarea } from "@/components/ui/textarea";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { listConflicts, rejectConflict, resolveConflict } from "@/lib/golden-record.functions";
import { defineCopy, useCopy } from "@/lib/locale";
import {
  canSettle,
  compareRows,
  decisionBlock,
  deferred,
  REASON_MAX,
  reasonValid,
  REVIEW_UNDO_MS,
  type ReviewDecision,
  type ReviewItem,
} from "@/lib/review-queue";
import { TableScroll } from "@/components/ui/table-scroll";

const COPY = defineCopy("components/admin/review/ReviewQueue", {
  ar: {
    title: "طابور المراجعة",
    hint: "قارن القيمة الحالية بالمقترحة، ثم اعتمد أو ارفض بسبب. لكل قرارٍ مهلةٌ للتراجع قبل أن يُرسل.",
    empty: "لا شيء ينتظر المراجعة.",
    emptyNext: "تصل البنود هنا حين يرفع مصدرٌ قيمةً تخالف الحالية.",
    open: "قارن",
    mine: "رفعتَه أنت: يحسمه غيرك",
    critical: "حرج",
    medium: "متوسط",
    low: "منخفض",
    before: "الحالية",
    after: "المطروحة",
    proposed: "المقترحة",
    wamy: "الندوة",
    office: "المكتب",
    approve: "اعتمد المقترحة",
    reject: "ارفض وأبقِ الحالية",
    reason: "سبب الرفض (إلزامي)",
    reasonHint: "من 5 إلى 500 حرف، ويُحفظ في السجلّ.",
    queuedApprove: "سيُعتمد التغيير بعد لحظات.",
    queuedReject: "سيُرفض التغيير بعد لحظات.",
    undo: "تراجع",
    undone: "أُلغي القرار، ولم يُرسل شيء.",
    done: "تم الحسم.",
    reasonRequired: "اكتب سبب الرفض.",
  },
  en: {
    title: "Review queue",
    hint: "Compare the current value with the proposed one, then approve or reject with a reason. Each decision waits a moment so you can undo it before it is sent.",
    empty: "Nothing is waiting for review.",
    emptyNext: "Items arrive here when a source uploads a value that differs from the current one.",
    open: "Compare",
    mine: "You uploaded this: someone else settles it",
    critical: "Critical",
    medium: "Medium",
    low: "Low",
    before: "Current",
    after: "Offered",
    proposed: "Proposed",
    wamy: "WAMY",
    office: "Office",
    approve: "Approve proposed",
    reject: "Reject and keep current",
    reason: "Reason for rejection (required)",
    reasonHint: "5 to 500 characters, kept in the log.",
    queuedApprove: "The change will be approved in a moment.",
    queuedReject: "The change will be rejected in a moment.",
    undo: "Undo",
    undone: "Decision cancelled, nothing was sent.",
    done: "Settled.",
    reasonRequired: "Write a reason for rejecting.",
  },
});

/**
 * طابور المراجعة للمشرفين والإدارة: قائمةٌ ودرج مقارنة جنباً إلى جنب.
 * يعيد استعمال `admin_conflict_resolve` للاعتماد و`admin_conflict_reject` للرفض؛
 * القاعدة تحرس العينين، والواجهة لا تعرض زرّ حسمٍ لما رفعه الناظر نفسه.
 */
export function ReviewQueue({ country }: { country: string | null }) {
  const t = useCopy(COPY);
  const s = useCopy(SOURCES_COPY);
  const err = useWorkErr();
  const qc = useQueryClient();
  const dk = useDataKey([]);
  const key = useDataKey(["golden-conflicts", country, "review"]);
  const fetchList = useDataFn("golden.conflicts", listConflicts);
  const list = useQuery({
    queryKey: key,
    queryFn: () => fetchList({ data: { country, limit: 100 } }),
  });
  const approveFn = useDataFn("golden.resolveConflict", resolveConflict);
  const rejectFn = useDataFn("golden.rejectConflict", rejectConflict);
  const send = useMutation({
    mutationFn: (d: ReviewDecision) =>
      d.action === "approve"
        ? approveFn({ data: { id: d.id, choice: "accept" } })
        : rejectFn({ data: { id: d.id, reason: d.reason ?? "" } }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [...dk, "golden-conflicts"] });
      void qc.invalidateQueries({ queryKey: [...dk, "data-health"] });
      void qc.invalidateQueries({ queryKey: [...dk, "queue-counts"] });
      void qc.invalidateQueries({ queryKey: [...dk, "today-strip"] });
      void qc.invalidateQueries({ queryKey: [...dk, "decision-log"] });
    },
    onSuccess: (res, d) => {
      if (!res.ok) {
        setHidden((h) => h.filter((x) => x !== d.id));
        return void toast.error(err(res.error));
      }
      toast.success(t.done);
    },
  });

  const [openId, setOpenId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [hidden, setHidden] = useState<string[]>([]);
  const pending = useRef(new Map<string, ReturnType<typeof deferred>>());
  // مغادرة الشاشة ترسل ما انتهت مهلته عملياً: القرار المؤجّل لا يضيع بصمت.
  useEffect(() => {
    const map = pending.current;
    return () => map.forEach((p) => p.flush());
  }, []);

  const rows = (list.data?.ok ? (list.data.data as ReviewItem[]) : []).filter(
    (x) => !hidden.includes(x.id),
  );
  const open = rows.find((x) => x.id === openId) ?? null;

  const decide = (item: ReviewItem, d: ReviewDecision) => {
    const block = decisionBlock(item, d);
    if (block) return void toast.error(block === "reason_required" ? t.reasonRequired : err(block));
    setHidden((h) => [...h, item.id]);
    setOpenId(null);
    setReason("");
    const job = deferred(() => {
      pending.current.delete(item.id);
      send.mutate(d);
    });
    pending.current.set(item.id, job);
    toast(d.action === "approve" ? t.queuedApprove : t.queuedReject, {
      duration: REVIEW_UNDO_MS,
      action: {
        label: t.undo,
        onClick: () => {
          if (job.cancel()) {
            pending.current.delete(item.id);
            setHidden((h) => h.filter((x) => x !== item.id));
            toast(t.undone);
          }
        },
      },
    });
  };

  const risk = (r: ReviewItem["risk"]) =>
    r === "critical" ? (
      <StateChip tone="danger">{t.critical}</StateChip>
    ) : r === "medium" ? (
      <StateChip tone="warning">{t.medium}</StateChip>
    ) : (
      <StateChip>{t.low}</StateChip>
    );

  return (
    <section aria-labelledby="review-queue-title" className="space-y-4">
      <div className="space-y-1">
        <h2 id="review-queue-title" className="text-lg font-bold">
          {t.title}
        </h2>
        <p className="text-muted-foreground text-sm leading-7">{t.hint}</p>
      </div>
      <PanelState
        pending={list.isPending}
        failed={!!list.data && !list.data.ok}
        empty={rows.length === 0}
        emptyTitle={t.empty}
        emptyNext={t.emptyNext}
        onRetry={() => void list.refetch()}
      >
        <ul className="divide-border divide-y rounded-xl border">
          {rows.map((x) => (
            <li key={x.id} className="flex min-w-0 flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-bold">{s.fields[x.field] ?? x.field}</span>
                  <span className="text-muted-foreground font-mono text-xs" dir="ltr">
                    <DemoCode code={x.code} />
                  </span>
                  {risk(x.risk)}
                  {!canSettle(x) && <StateChip tone="info">{t.mine}</StateChip>}
                </p>
                <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                  <V v={x.current} />
                  <DirIcon sense="forward" kind="arrow" className="size-3.5" />
                  <V v={x.proposed ?? x.office ?? x.wamy} />
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setOpenId(x.id)}>
                {t.open}
              </Button>
            </li>
          ))}
        </ul>
      </PanelState>

      <Sheet
        open={!!open}
        onOpenChange={(v) => {
          if (!v) {
            setOpenId(null);
            setReason("");
          }
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle>
                  {s.fields[open.field] ?? open.field}{" "}
                  <span className="text-muted-foreground font-mono text-sm" dir="ltr">
                    <DemoCode code={open.code} />
                  </span>
                </SheetTitle>
                <SheetDescription>{risk(open.risk)}</SheetDescription>
              </SheetHeader>
              <div className="space-y-4 px-4">
                <TableScroll label={s.fields[open.field] ?? open.field}>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-muted-foreground text-xs">
                        <th scope="col" className="p-2 text-start font-semibold" />
                        <th scope="col" className="p-2 text-start font-semibold">
                          {t.before}
                        </th>
                        <th scope="col" className="p-2 text-start font-semibold">
                          {t.after}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-border divide-y">
                      {compareRows(open).map((r) => (
                        <tr key={r.key} data-changed={r.changed ? "" : undefined}>
                          <th scope="row" className="p-2 text-start font-semibold">
                            {t[r.key]}
                          </th>
                          <td className="p-2">
                            <V v={r.before} />
                          </td>
                          <td className={r.changed ? "bg-warning/10 p-2" : "p-2"}>
                            <V v={r.after} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableScroll>
                {canSettle(open) ? (
                  <label className="block space-y-1">
                    <span className="text-sm font-semibold">{t.reason}</span>
                    <Textarea
                      value={reason}
                      maxLength={REASON_MAX}
                      onChange={(e) => setReason(e.target.value)}
                      aria-describedby="review-reason-hint"
                    />
                    <span id="review-reason-hint" className="text-muted-foreground text-xs">
                      {t.reasonHint}
                    </span>
                  </label>
                ) : (
                  <StateChip tone="info">{t.mine}</StateChip>
                )}
                <FourEyesNote />
              </div>
              {canSettle(open) && (
                <SheetFooter className="flex-row flex-wrap gap-2">
                  <Button onClick={() => decide(open, { id: open.id, action: "approve" })}>
                    {t.approve}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!reasonValid(reason)}
                    onClick={() => decide(open, { id: open.id, action: "reject", reason })}
                  >
                    {t.reject}
                  </Button>
                </SheetFooter>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
