import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { holdActions, holdReasonOk, type HoldKind } from "@/lib/platform-holds";
import {
  approveHoldLift,
  getHoldOverview,
  reapplyHold,
  requestHoldLift,
} from "@/lib/platform-holds.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/PlatformHolds", {
  ar: {
    title: "قفل الدفع وقفل البريد",
    lead: "الرفع يطلبه مشرفٌ ويعتمده مشرفٌ آخر. إعادة القفل فورية من مشرفٍ واحد للأمان. السبب مطلوب، وكلّ حركةٍ تُسجَّل في تدقيقٍ لا يُعدَّل.",
    payments: "قفل الدفع",
    email: "قفل البريد",
    held: "قائم",
    lifted: "مرفوع",
    reason: "السبب (خمسة أحرف على الأقلّ)",
    request: "اطلب الرفع",
    approve: "اعتمد الرفع",
    reapply: "أعد القفل الآن",
    emailFirst: "ارفع قفل البريد أوّلاً: من يدفع والبريد مغلق لا تصله رسالة إيصاله.",
    waitOther: "طلبك ينتظر اعتماد مشرفٍ آخر.",
    pendingBy: "طلب رفعٍ معلّق، سببه:",
    done: "سُجّلت الحركة.",
    failed: "تعذّر التنفيذ.",
    same_admin: "صاحب الطلب لا يعتمده. يعتمده مشرفٌ آخر.",
    already_pending: "يوجد طلبٌ معلّق لهذا القفل.",
    not_pending: "لم يعد الطلب معلّقاً. حدّث اللوحة.",
    recent: "آخر الحركات",
    action_request_lift: "طلب رفع",
    action_approve_lift: "اعتماد رفع",
    action_reapply: "إعادة قفل",
    action_withdraw: "سحب طلب",
  },
  en: {
    title: "Payment and email holds",
    lead: "Lifting is requested by one admin and approved by a different admin. Re-applying is immediate by one admin, for safety. A reason is required, and every action is recorded in an audit that cannot be edited.",
    payments: "Payment hold",
    email: "Email hold",
    held: "On",
    lifted: "Lifted",
    reason: "Reason (at least five characters)",
    request: "Request lift",
    approve: "Approve lift",
    reapply: "Re-apply hold now",
    emailFirst:
      "Lift the email hold first: whoever pays while email is held gets no receipt email.",
    waitOther: "Your request is waiting for another admin to approve.",
    pendingBy: "A lift request is pending, reason:",
    done: "Action recorded.",
    failed: "Could not complete.",
    same_admin: "The requester cannot approve. Another admin approves.",
    already_pending: "A request is already pending for this hold.",
    not_pending: "The request is no longer pending. Refresh the panel.",
    recent: "Recent actions",
    action_request_lift: "Lift requested",
    action_approve_lift: "Lift approved",
    action_reapply: "Hold re-applied",
    action_withdraw: "Request withdrawn",
  },
});

const KEY = ["platform-holds"];

/** رفع القفلين بعينين وإعادتهما فوراً؛ القاعدة تفرض ذلك، واللوحة تعرض ما يملكه المشرف. */
export default function PlatformHolds() {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const read = useServerFn(getHoldOverview);
  const request = useServerFn(requestHoldLift);
  const approve = useServerFn(approveHoldLift);
  const reapply = useServerFn(reapplyHold);
  const q = useQuery({ queryKey: KEY, queryFn: () => read() });
  const [reasons, setReasons] = useState<Record<HoldKind, string>>({ payments: "", email: "" });
  const [busy, setBusy] = useState(false);
  const o = q.data && q.data.ok ? q.data.data : null;

  const run = async (hold: HoldKind, call: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    try {
      const res = await call();
      if (!res.ok) {
        const code = res.error as keyof typeof t;
        const msg = t[code];
        toast.error(typeof msg === "string" ? msg : t.failed);
      } else {
        toast.success(t.done);
        setReasons((r) => ({ ...r, [hold]: "" }));
      }
    } catch {
      toast.error(t.failed);
    } finally {
      setBusy(false);
      await qc.invalidateQueries({ queryKey: KEY });
      await qc.invalidateQueries({ queryKey: ["launch-readiness"] });
    }
  };

  return (
    <section
      aria-labelledby="platform-holds"
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      data-platform-holds
    >
      <h2 id="platform-holds" className="font-display text-xl font-bold">
        {t.title}
      </h2>
      <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{t.lead}</p>
      <PanelState
        pending={q.isPending}
        failed={q.isError || (q.data !== undefined && !q.data.ok)}
        onRetry={() => void q.refetch()}
        empty={false}
        emptyTitle=""
        emptyNext=""
      >
        {null}
      </PanelState>
      {o && (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {(["payments", "email"] as const).map((hold) => {
            const on = hold === "payments" ? o.payments_on_hold : o.email_on_hold;
            const actions = holdActions(o, hold);
            const req = o.pending.find((r) => r.hold === hold);
            const reason = reasons[hold];
            const okReason = holdReasonOk(reason);
            return (
              <div
                key={hold}
                className="rounded-2xl border border-border p-4"
                data-hold={hold}
                data-on={on}
              >
                <p className="font-bold">
                  {t[hold]}
                  <span className="ms-2 text-xs font-normal text-muted-foreground">
                    {on ? t.held : t.lifted}
                  </span>
                </p>
                {req && (
                  <p className="mt-2 text-sm leading-6 break-words text-muted-foreground">
                    {t.pendingBy} {req.reason}
                  </p>
                )}
                {hold === "payments" && o.email_on_hold && (
                  <p className="mt-2 text-sm leading-6" data-email-first>
                    {t.emailFirst}
                  </p>
                )}
                {actions.includes("wait_other") && (
                  <p className="mt-2 text-sm leading-6">{t.waitOther}</p>
                )}
                <label className="mt-3 block text-sm" htmlFor={`hold-reason-${hold}`}>
                  {t.reason}
                </label>
                <Textarea
                  id={`hold-reason-${hold}`}
                  className="mt-1"
                  rows={2}
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReasons((r) => ({ ...r, [hold]: e.target.value }))}
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  {actions.includes("request") && (
                    <Button
                      size="sm"
                      disabled={busy || !okReason}
                      onClick={() => void run(hold, () => request({ data: { hold, reason } }))}
                    >
                      {t.request}
                    </Button>
                  )}
                  {actions.includes("approve") && req && (
                    <Button
                      size="sm"
                      disabled={busy || !okReason}
                      onClick={() =>
                        void run(hold, () => approve({ data: { id: req.id, reason } }))
                      }
                    >
                      {t.approve}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !okReason}
                    onClick={() => void run(hold, () => reapply({ data: { hold, reason } }))}
                  >
                    {t.reapply}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {o && o.recent.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-bold">{t.recent}</h3>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            {o.recent.map((a, i) => (
              <li key={`${a.at}-${i}`} className="break-words">
                <bdi dir="ltr">{a.at.slice(0, 16).replace("T", " ")}</bdi>، {t[a.hold]}،{" "}
                {t[`action_${a.action}`]}: {a.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
