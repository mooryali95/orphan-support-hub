import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StateChip } from "@/components/ui/state-chip";
import { useDemo } from "@/lib/demo-mode";
import { formatDate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import {
  amountActions,
  amountInputOk,
  reasonOk,
  type AmountMode,
  type AmountRow,
  type AmountStatus,
} from "@/lib/sponsorship-amounts";
import {
  draftAmount,
  editAmount,
  getAmountOverview,
  publishAmount,
  retireAmount,
  submitAmount,
} from "@/lib/sponsorship-amounts.functions";

/**
 * مبلغ الكفالة الشهرية لكلّ دولةٍ أساسية أو DEFAULT، بكلّ عملةٍ وحدها (لا تحويل).
 * مسودّةٌ فإرسالٌ فنشرٌ بمشرفٍ آخر لم ينشئ ولم يعدّل ولم يرسل، بجلسة aal2 وسببٍ مكتوب.
 * القاعدة تفرض ذلك كلّه (`admin_sponsorship_amount_*`)، واللوحة تعرض ما يملكه المشرف.
 */
export const COPY = defineCopy("components/admin/payments/SponsorshipAmountsAdmin", {
  ar: {
    title: "مبلغ الكفالة الشهرية للطفل",
    lead: "يُحدَّد لكلّ دولةٍ أساسية أو لكلّ الدول (DEFAULT)، بكلّ عملةٍ وحدها بلا تحويل. ينشره مشرفٌ غير الذي أنشأه أو عدّله أو أرسله، بسببٍ مكتوب. الكفالات القائمة تبقى بمبلغها وعملتها.",
    live: "الساري الآن",
    noLive: "لا مبلغ منشور",
    viaDefault: "يتبع DEFAULT",
    add: "مبلغٌ جديد",
    scope: "النطاق",
    currency: "العملة",
    amount: "المبلغ الشهري",
    from: "يسري من",
    note: "ملاحظة (اختيارية)",
    save: "احفظ المسودّة",
    reason: "السبب (ثلاثة أحرف على الأقلّ)",
    edit: "احفظ التعديل",
    submit: "أرسل للاعتماد",
    publish: "اعتمد وانشر",
    retire: "اسحب",
    waitOther: "ينتظر اعتماد مشرفٍ آخر لم يكتبه.",
    history: "النسخ",
    audit: "آخر الحركات",
    by: (who: string, when: string) => `${who} · ${when}`,
    created: "أنشأها",
    submitted: "أرسلها",
    approved: "اعتمدها",
    retired: "سحبها",
    editors: (n: number) => `محرّرون: ${n}`,
    s_draft: "مسودّة",
    s_submitted: "بانتظار الاعتماد",
    s_published: "منشور",
    s_retired: "مسحوب",
    a_draft: "مسودّة",
    a_edit: "تعديل",
    a_submit: "إرسال",
    a_publish: "نشر",
    a_retire: "سحب",
    none: "لا نسخ بعد.",
    noneNext:
      "حتى يُنشر مبلغ تقترح صفحة الطفل ما كانت تقترحه، ولا يُفرض حدٌّ أدنى. أضف مبلغاً لكلّ دولةٍ أساسية أو DEFAULT.",
    done: "سُجّلت الحركة.",
    failed: "تعذّر التنفيذ.",
    mfa_required: "الكتابة تحتاج جلسةً بعامل تحقّق ثانٍ. فعّله من حسابك ثم عد.",
    same_approver: "لا يعتمد المبلغ من أنشأه أو عدّله أو أرسله. يعتمده مشرفٌ آخر.",
    draft_exists: "لهذا النطاق والعملة مسودّةٌ مفتوحة. عدّلها بدل إنشاء أخرى.",
    invalid_scope: "النطاق دولةٌ أساسية أو DEFAULT.",
    invalid_amount: "المبلغ عددٌ صحيح من 5 إلى 100000.",
    invalid_date: "تاريخ السريان اليوم أو بعده.",
    reason_required: "اكتب السبب.",
    not_submitted: "لم تعد النسخة بانتظار الاعتماد. حدّث اللوحة.",
    mode: "النمط",
    m_minimum: "حدٌّ أدنى (للكافل أن يزيد)",
    m_fixed: "مبلغٌ ثابت (المبلغ نفسه بالضبط)",
    modeShort_minimum: "حدّ أدنى",
    modeShort_fixed: "ثابت",
    invalid_mode: "النمط حدٌّ أدنى أو مبلغٌ ثابت.",
  },
  en: {
    title: "Monthly sponsorship amount per child",
    lead: "Set per core country or as a default (DEFAULT), in each currency on its own, never converted. Published by an admin other than the one who created, edited or submitted it, with a written reason. Existing sponsorships keep their amount and currency.",
    live: "Live now",
    noLive: "No published amount",
    viaDefault: "Follows DEFAULT",
    add: "New amount",
    scope: "Scope",
    currency: "Currency",
    amount: "Monthly amount",
    from: "Effective from",
    note: "Note (optional)",
    save: "Save draft",
    reason: "Reason (at least three characters)",
    edit: "Save edit",
    submit: "Submit for approval",
    publish: "Approve and publish",
    retire: "Retire",
    waitOther: "Waiting for another admin who did not write it.",
    history: "Versions",
    audit: "Recent actions",
    by: (who: string, when: string) => `${who} · ${when}`,
    created: "Created by",
    submitted: "Submitted by",
    approved: "Approved by",
    retired: "Retired by",
    editors: (n: number) => `Editors: ${n}`,
    s_draft: "Draft",
    s_submitted: "Awaiting approval",
    s_published: "Published",
    s_retired: "Retired",
    a_draft: "Draft",
    a_edit: "Edit",
    a_submit: "Submit",
    a_publish: "Publish",
    a_retire: "Retire",
    none: "No versions yet.",
    noneNext:
      "Until an amount is published, the child page suggests what it did before and no minimum applies. Add an amount for each core country or DEFAULT.",
    done: "Action recorded.",
    failed: "Could not complete.",
    mfa_required:
      "Writing needs a session with a second factor. Turn it on in your account, then come back.",
    same_approver:
      "Whoever created, edited or submitted the amount cannot approve it. Another admin approves.",
    draft_exists: "This scope and currency already have an open draft. Edit it instead.",
    invalid_scope: "The scope is a core country or DEFAULT.",
    invalid_amount: "The amount is a whole number from 5 to 100000.",
    invalid_date: "The effective date is today or later.",
    reason_required: "Write the reason.",
    not_submitted: "The version is no longer awaiting approval. Refresh the panel.",
    mode: "Mode",
    m_minimum: "Minimum (the sponsor may give more)",
    m_fixed: "Fixed (exactly this amount)",
    modeShort_minimum: "minimum",
    modeShort_fixed: "fixed",
    invalid_mode: "The mode is minimum or fixed.",
  },
});

export type T = (typeof COPY)["ar"];
const KEY = ["sponsorship-amounts"];
const TONE: Record<AmountStatus, "neutral" | "warning" | "success" | "info"> = {
  draft: "neutral",
  submitted: "warning",
  published: "success",
  retired: "info",
};

export default function SponsorshipAmountsAdmin() {
  const demo = useDemo();
  // التجربة لا تحمل مبالغ: اللوحة للإدارة الحقيقية وحدها.
  if (demo) return null;
  return <Panel />;
}

function Panel() {
  const t = useCopy(COPY);
  const locale = useLocale();
  const qc = useQueryClient();
  const read = useServerFn(getAmountOverview);
  const q = useQuery({ queryKey: KEY, queryFn: () => read() });
  const o = q.data && q.data.ok ? q.data.data : null;
  const [busy, setBusy] = useState(false);

  const run = async (call: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    try {
      const res = await call();
      if (!res.ok) {
        const msg = t[(res.error ?? "") as keyof T];
        toast.error(typeof msg === "string" ? msg : t.failed);
        return false;
      }
      toast.success(t.done);
      return true;
    } catch {
      toast.error(t.failed);
      return false;
    } finally {
      setBusy(false);
      await qc.invalidateQueries({ queryKey: KEY });
      await qc.invalidateQueries({ queryKey: ["launch-readiness"] });
    }
  };

  return (
    <section className="space-y-4" data-sponsorship-amounts aria-labelledby="sponsorship-amounts">
      <header>
        <h3 id="sponsorship-amounts" className="text-h3 font-bold">
          {t.title}
        </h3>
        <p className="text-muted-foreground text-body mt-1 max-w-prose">{t.lead}</p>
      </header>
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
        <>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-amount-live>
            {["DEFAULT", ...o.focus].map((scope) => {
              const live = o.live[scope] ?? [];
              const viaDefault =
                scope !== "DEFAULT" && live.length === 0 && (o.live["DEFAULT"] ?? []).length > 0;
              return (
                <li key={scope} className="border-border rounded-2xl border p-3" data-scope={scope}>
                  <p className="text-small font-bold" dir="ltr">
                    {scope}
                  </p>
                  <p className="text-body tabular-nums" dir="ltr">
                    {live.length
                      ? live
                          .map(
                            (a) =>
                              `${a.amount} ${a.currency} (${t[`modeShort_${a.mode ?? "minimum"}`]})`,
                          )
                          .join(" · ")
                      : viaDefault
                        ? t.viaDefault
                        : t.noLive}
                  </p>
                </li>
              );
            })}
          </ul>
          <NewAmount t={t} focus={o.focus} busy={busy} run={run} />
          <h4 className="text-title font-bold">{t.history}</h4>
          {o.rows.length === 0 ? (
            <div className="border-border rounded-2xl border border-dashed p-4" data-amount-empty>
              <p className="text-small font-bold">{t.none}</p>
              <p className="text-muted-foreground text-small mt-1 max-w-prose">{t.noneNext}</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {o.rows.map((row) => (
                <Version key={row.id} t={t} row={row} busy={busy} run={run} locale={locale} />
              ))}
            </ul>
          )}
          {o.audit.length > 0 && (
            <details className="border-border rounded-2xl border">
              <summary className="text-small flex min-h-11 cursor-pointer items-center px-3 font-bold">
                {t.audit}
              </summary>
              <ul className="text-small space-y-1 px-3 pb-3">
                {o.audit.map((a, i) => (
                  <li key={i} className="text-muted-foreground">
                    {t[`a_${a.action}` as keyof T] as string} ·{" "}
                    <span dir="ltr">{a.actor ?? "—"}</span> · {formatDate(a.at, locale)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

export type Run = (call: () => Promise<{ ok: boolean; error?: string }>) => Promise<boolean>;

function NewAmount({ t, focus, busy, run }: { t: T; focus: string[]; busy: boolean; run: Run }) {
  const draft = useServerFn(draftAmount);
  const [scope, setScope] = useState("DEFAULT");
  const [currency, setCurrency] = useState("USD");
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<AmountMode>("minimum");
  const ok = amountInputOk(amount) && /^[A-Z]{3}$/.test(currency);
  return (
    <form
      className="border-border grid gap-3 rounded-2xl border p-3 sm:grid-cols-2 lg:grid-cols-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return;
        const done = await run(() =>
          draft({
            data: {
              scope,
              currency,
              amount: Number(amount),
              effectiveFrom: from || null,
              note: note.trim() || null,
              mode,
            },
          }),
        );
        if (done) {
          setAmount("");
          setNote("");
        }
      }}
      data-amount-new
    >
      <p className="text-small font-bold sm:col-span-2 lg:col-span-6">{t.add}</p>
      <label className="text-small">
        <span className="text-muted-foreground text-caption mb-1 block">{t.scope}</span>
        <select
          className="border-input bg-background min-h-11 w-full rounded-md border px-3"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          {["DEFAULT", ...focus].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <label className="text-small">
        <span className="text-muted-foreground text-caption mb-1 block">{t.currency}</span>
        <Input
          className="min-h-11"
          dir="ltr"
          maxLength={3}
          value={currency}
          onChange={(e) => setCurrency(e.target.value.toUpperCase())}
        />
      </label>
      <label className="text-small">
        <span className="text-muted-foreground text-caption mb-1 block">{t.amount}</span>
        <Input
          className="min-h-11"
          dir="ltr"
          inputMode="numeric"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <label className="text-small">
        <span className="text-muted-foreground text-caption mb-1 block">{t.mode}</span>
        <select
          className="border-input bg-background min-h-11 w-full rounded-md border px-3"
          value={mode}
          onChange={(e) => setMode(e.target.value as AmountMode)}
          data-amount-mode
        >
          <option value="minimum">{t.m_minimum}</option>
          <option value="fixed">{t.m_fixed}</option>
        </select>
      </label>
      <label className="text-small">
        <span className="text-muted-foreground text-caption mb-1 block">{t.from}</span>
        <Input
          className="min-h-11"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <label className="text-small">
        <span className="text-muted-foreground text-caption mb-1 block">{t.note}</span>
        <Input className="min-h-11" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="sm:col-span-2 lg:col-span-6">
        <Button type="submit" className="min-h-11" disabled={busy || !ok}>
          {t.save}
        </Button>
      </div>
    </form>
  );
}

export function Version({
  t,
  row,
  busy,
  run,
  locale,
}: {
  t: T;
  row: AmountRow;
  busy: boolean;
  run: Run;
  locale: string;
}) {
  const edit = useServerFn(editAmount);
  const submit = useServerFn(submitAmount);
  const publish = useServerFn(publishAmount);
  const retire = useServerFn(retireAmount);
  const can = amountActions(row);
  const [amount, setAmount] = useState(String(row.amount));
  const [mode, setMode] = useState<AmountMode>(row.mode ?? "minimum");
  const [reason, setReason] = useState("");
  const when = (d: string | null) => (d ? formatDate(d, locale) : "");
  const who = (label: string, by: string | null, at: string | null) =>
    by ? (
      <li>
        {label}: <span dir="ltr">{t.by(by, when(at))}</span>
      </li>
    ) : null;

  return (
    <li
      className="border-border rounded-2xl border p-3"
      data-amount-row={row.id}
      data-status={row.status}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-body font-bold tabular-nums" dir="ltr">
          {row.scope} · {row.amount} {row.currency} · v{row.version}
        </span>
        <StateChip tone={row.mode === "fixed" ? "info" : "neutral"}>
          {t[`m_${row.mode ?? "minimum"}`]}
        </StateChip>
        <StateChip tone={TONE[row.status]}>{t[`s_${row.status}`]}</StateChip>
        <span className="text-muted-foreground text-small">
          {t.from}: {when(row.effective_from)}
        </span>
      </div>
      <ul className="text-muted-foreground text-small mt-2 space-y-0.5">
        {who(t.created, row.created_by, row.created_at)}
        {who(t.submitted, row.submitted_by, row.submitted_at)}
        {who(t.approved, row.approved_by, row.published_at)}
        {who(t.retired, row.retired_by, row.retired_at)}
        {row.editors > 0 && <li>{t.editors(row.editors)}</li>}
        {row.note && <li className="break-words">{row.note}</li>}
      </ul>
      {can.waitOther && <p className="text-small mt-2">{t.waitOther}</p>}
      {(can.edit || can.publish || can.retire) && (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {can.edit && (
            <>
              <Input
                aria-label={t.amount}
                className="min-h-11 w-32"
                dir="ltr"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <select
                aria-label={t.mode}
                className="border-input bg-background min-h-11 rounded-md border px-3"
                value={mode}
                onChange={(e) => setMode(e.target.value as AmountMode)}
              >
                <option value="minimum">{t.m_minimum}</option>
                <option value="fixed">{t.m_fixed}</option>
              </select>
              <Button
                variant="outline"
                className="min-h-11"
                disabled={
                  busy ||
                  !amountInputOk(amount) ||
                  (Number(amount) === row.amount && mode === (row.mode ?? "minimum"))
                }
                onClick={() =>
                  void run(() =>
                    edit({
                      data: {
                        id: row.id,
                        amount: Number(amount),
                        effectiveFrom: null,
                        note: row.note,
                        mode,
                      },
                    }),
                  )
                }
              >
                {t.edit}
              </Button>
            </>
          )}
          {can.submit && (
            <Button
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => void run(() => submit({ data: { id: row.id } }))}
            >
              {t.submit}
            </Button>
          )}
          {(can.publish || can.retire) && (
            <Input
              aria-label={t.reason}
              placeholder={t.reason}
              className="min-h-11 min-w-48 flex-1"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          {can.publish && (
            <Button
              className="min-h-11"
              disabled={busy || !reasonOk(reason)}
              onClick={() => void run(() => publish({ data: { id: row.id, reason } }))}
            >
              {t.publish}
            </Button>
          )}
          {can.retire && (
            <Button
              variant="outline"
              className="min-h-11"
              disabled={busy || !reasonOk(reason)}
              onClick={() => void run(() => retire({ data: { id: row.id, reason } }))}
            >
              {t.retire}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
