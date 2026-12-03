import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  LIMITS,
  campaignActions,
  campaignError,
  checkCampaign,
  holdoutSize,
  type CampaignDraft,
  type CampaignError,
  type CampaignRow,
  type CampaignStatus,
} from "@/lib/contact-center/campaigns";
import {
  approveCampaign,
  campaignOptions,
  cancelCampaign,
  listCampaigns,
  pauseCampaign,
  previewCampaign,
  resumeCampaign,
  returnCampaign,
  saveCampaign,
  submitCampaign,
} from "@/lib/contact-center/campaigns.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/CampaignManager", {
  ar: {
    title: "الحملات",
    lead: "الحملة تربط لقطة شريحة مجمّدة بنسخة قالب معتمدة. يكتبها مدير ويعتمدها مدير آخر لم يحرّرها. ترسل على دفعات، ولا ترسل من التاسعة مساءً إلى الثامنة صباحاً بتوقيت بلد المستلم، وتمرّ كل رسالة ببوابة الإرسال وسقوفها. المجموعة الضابطة تُسجَّل ولا يصلها شيء. تتوقف الحملة وحدها إن تجاوزت الشكاوى أو الارتدادات حدّها.",
    none: "لا حملات بعد.",
    add: "حملة جديدة",
    choose: "اختر",
    noOptions:
      "تحتاج الحملة شريحة مجمّدة بغرض الأثر أو الدعوات أو الاستبيان أو الشركاء، وقالباً معتمداً بالغرض نفسه لا يستعمل إلا اسم البلد.",
    nameAr: "اسم الحملة بالعربية",
    nameEn: "الاسم بالإنجليزية (اختياري)",
    snapshot: "لقطة الشريحة",
    template: "نسخة القالب المعتمدة",
    holdout: "المجموعة الضابطة ٪",
    batchSize: "حجم الدفعة",
    batchMinutes: "دقائق بين الدفعات",
    complaintPct: "حد الشكاوى ٪",
    bouncePct: "حد الارتدادات الصلبة ٪",
    startsAt: "موعد البدء",
    members: "عضو",
    expectedHoldout: "في المجموعة الضابطة تقريباً",
    save: "احفظ مسودة",
    cancel: "إلغاء",
    edit: "عدّل",
    submit: "أرسل للاعتماد",
    approve: "اعتمد",
    returnBack: "أعد إلى المؤلف",
    pause: "أوقف",
    resume: "استأنف",
    stop: "ألغِ الحملة",
    note: "السبب أو الملاحظة",
    preview: "معاينة",
    hidePreview: "أخفِ المعاينة",
    editWarn: "هذه الحملة معتمدة. الحفظ يبطل اعتمادها ويعيدها مسودة.",
    mine: "أنشأت هذه الحملة أو حرّرتها، فيعتمدها أو يستأنفها مدير آخر.",
    autoPaused: "توقفت وحدها",
    reviewNote: "ملاحظة المراجع",
    done: "تم.",
    gateNow: "حال البوابة الآن لأعضاء اللقطة",
    quietNow: "بلدان في وقت الهدوء الآن",
    results: "النتائج",
    sample: "بلد المثال",
    status: {
      draft: "مسودة",
      in_review: "قيد الاعتماد",
      approved: "معتمدة، تنتظر موعدها",
      running: "تعمل",
      paused: "موقوفة",
      completed: "اكتملت",
      cancelled: "أُلغيت",
    } as Record<CampaignStatus, string>,
    counts: {
      total: "الكل",
      holdout: "الضابطة",
      queued: "في الطابور",
      enqueued: "أُدرجت",
      sent: "أُرسلت",
      failed: "تعذّرت",
      skipped: "مُنعت",
      cancelled: "أُلغيت",
      complaints: "شكاوى",
      hard_bounces: "ارتدادات صلبة",
    } as Record<string, string>,
    reasons: {
      complaints: "الشكاوى فوق الحد",
      hard_bounces: "الارتدادات فوق الحد",
      template_not_approved: "القالب لم يعد معتمداً",
      cap_fundraising: "سقف الدعوات",
      cap_monthly: "السقف الشهري",
      no_consent: "بلا موافقة",
      sample: "جهة تجربة أو عيّنة",
      consent_withdrawn: "سحب الموافقة",
      opted_out: "أوقف الرسائل",
      user_unsubscribed: "أوقف البريد",
      suppressed: "إيقاف دائم",
      visibility: "مستوى الإفصاح",
      platform_hold: "تعليق البريد",
      erased: "محو",
      ok: "يمكن الإرسال",
    } as Record<string, string>,
    errors: {
      forbidden: "الحملات للمدير وحده.",
      not_found: "غير موجودة.",
      bad_state: "حالة الحملة تغيّرت. حدّث القائمة.",
      bad_snapshot: "اختر لقطة شريحة.",
      bad_schedule: "اختر موعداً قادماً.",
      bad_purpose: "غرض الخدمة لا يكون حملة.",
      bad_config: "راجع الاسم والنسب والمعدلات.",
      purpose_mismatch: "غرض القالب يختلف عن غرض الشريحة.",
      template_not_approved: "القالب غير معتمد.",
      unsupported_var: "القالب يستعمل متغيراً غير اسم البلد.",
      four_eyes: "من أنشأ الحملة أو حرّرها لا يعتمدها ولا يستأنفها.",
      stale: "تغيّر الإعداد بعد أن رأيته. حدّث وراجعه من جديد.",
      note_required: "اكتب السبب.",
      failed: "تعذّر الطلب.",
    } as Record<CampaignError, string>,
  },
  en: {
    title: "Campaigns",
    lead: "A campaign links a frozen segment snapshot to an approved template version. One admin writes it and another admin who did not edit it approves it. It sends in batches, never between 9 pm and 8 am in the recipient's country, and every message passes the send gate and its caps. The holdout group is recorded and receives nothing. The campaign pauses itself when complaints or hard bounces pass their limit.",
    none: "No campaigns yet.",
    add: "New campaign",
    choose: "Choose",
    noOptions:
      "A campaign needs a frozen segment for impact, appeals, surveys or partners, and an approved template with the same purpose that uses only the country name.",
    nameAr: "Arabic campaign name",
    nameEn: "English name (optional)",
    snapshot: "Segment snapshot",
    template: "Approved template version",
    holdout: "Holdout %",
    batchSize: "Batch size",
    batchMinutes: "Minutes between batches",
    complaintPct: "Complaint limit %",
    bouncePct: "Hard bounce limit %",
    startsAt: "Start time",
    members: "members",
    expectedHoldout: "in the holdout, about",
    save: "Save draft",
    cancel: "Cancel",
    edit: "Edit",
    submit: "Submit for approval",
    approve: "Approve",
    returnBack: "Return to author",
    pause: "Pause",
    resume: "Resume",
    stop: "Cancel campaign",
    note: "Reason or note",
    preview: "Preview",
    hidePreview: "Hide preview",
    editWarn: "This campaign is approved. Saving voids the approval and returns it to draft.",
    mine: "You created or edited this campaign, so another admin approves or resumes it.",
    autoPaused: "Paused itself",
    reviewNote: "Reviewer note",
    done: "Done.",
    gateNow: "Send gate now for snapshot members",
    quietNow: "Countries in quiet hours now",
    results: "Results",
    sample: "Sample country",
    status: {
      draft: "Draft",
      in_review: "In review",
      approved: "Approved, waiting for its start",
      running: "Running",
      paused: "Paused",
      completed: "Completed",
      cancelled: "Cancelled",
    } as Record<CampaignStatus, string>,
    counts: {
      total: "All",
      holdout: "Holdout",
      queued: "Queued",
      enqueued: "Enqueued",
      sent: "Sent",
      failed: "Failed",
      skipped: "Blocked",
      cancelled: "Cancelled",
      complaints: "Complaints",
      hard_bounces: "Hard bounces",
    } as Record<string, string>,
    reasons: {
      complaints: "Complaints over the limit",
      hard_bounces: "Bounces over the limit",
      template_not_approved: "Template no longer approved",
      cap_fundraising: "Appeal cap",
      cap_monthly: "Monthly cap",
      no_consent: "No consent",
      sample: "Trial or sample contact",
      consent_withdrawn: "Consent withdrawn",
      opted_out: "Opted out",
      user_unsubscribed: "Email turned off",
      suppressed: "Permanent stop",
      visibility: "Disclosure level",
      platform_hold: "Email hold",
      erased: "Erased",
      ok: "Can send",
    } as Record<string, string>,
    errors: {
      forbidden: "Campaigns are for admins only.",
      not_found: "Not found.",
      bad_state: "The campaign state changed. Refresh the list.",
      bad_snapshot: "Choose a segment snapshot.",
      bad_schedule: "Choose a future start time.",
      bad_purpose: "Service messages are not campaigns.",
      bad_config: "Check the name, percentages and rates.",
      purpose_mismatch: "The template purpose differs from the segment purpose.",
      template_not_approved: "The template is not approved.",
      unsupported_var: "The template uses a variable other than the country name.",
      four_eyes: "Whoever created or edited the campaign cannot approve or resume it.",
      stale: "The settings changed after you saw them. Refresh and review again.",
      note_required: "Write a reason.",
      failed: "The request failed.",
    } as Record<CampaignError, string>,
  },
});

type Draft = CampaignDraft & { id: string | null };

const pad = (n: number) => String(n).padStart(2, "0");
/** قيمة datetime-local بالتوقيت المحلي للمتصفح. */
const localInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

const fresh = (): Draft => ({
  id: null,
  nameAr: "",
  nameEn: "",
  snapshotId: "",
  templateId: "",
  holdoutPct: 10,
  batchSize: 200,
  batchMinutes: 15,
  complaintPct: 0.3,
  bouncePct: 3,
  startsAt: localInput(new Date(Date.now() + 60 * 60_000)),
});

const fromRow = (r: CampaignRow): Draft => ({
  id: r.id,
  nameAr: r.name_ar,
  nameEn: r.name_en ?? "",
  snapshotId: r.snapshot_id,
  templateId: r.template_id,
  holdoutPct: r.holdout_pct,
  batchSize: r.batch_size,
  batchMinutes: r.batch_minutes,
  complaintPct: Number(r.complaint_limit_pct),
  bouncePct: Number(r.bounce_limit_pct),
  startsAt: localInput(new Date(r.starts_at)),
});

const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const COUNT_KEYS = [
  "total",
  "holdout",
  "queued",
  "enqueued",
  "sent",
  "failed",
  "skipped",
  "complaints",
  "hard_bounces",
] as const;

/** الحملات: الإعداد والمعاينة والاعتماد بالعينين والجدولة والإيقاف والنتائج (أعداد فقط). */
export default function CampaignManager() {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const list = useServerFn(listCampaigns);
  const options = useServerFn(campaignOptions);
  const save = useServerFn(saveCampaign);
  const submit = useServerFn(submitCampaign);
  const approve = useServerFn(approveCampaign);
  const giveBack = useServerFn(returnCampaign);
  const pause = useServerFn(pauseCampaign);
  const resume = useServerFn(resumeCampaign);
  const stop = useServerFn(cancelCampaign);
  const q = useQuery({ queryKey: ["cc-campaigns"], queryFn: () => list() });
  const opts = useQuery({ queryKey: ["cc-campaign-options"], queryFn: () => options() });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editingApproved, setEditingApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const err = (e: string) => t.errors[campaignError(e)];
  const reason = (r: string) => t.reasons[r] ?? r;

  async function run(
    fn: () => Promise<{ ok: true; data: unknown } | { ok: false; error: CampaignError }>,
    after?: () => void,
  ) {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) return void toast.error(err(r.error));
      toast.success(t.done);
      after?.();
      await qc.invalidateQueries({ queryKey: ["cc-campaigns"] });
    } catch {
      toast.error(t.errors.failed);
    } finally {
      setBusy(false);
    }
  }

  const o = opts.data?.ok ? opts.data.data : null;
  const snap = draft && o ? o.snapshots.find((s) => s.snapshot_id === draft.snapshotId) : undefined;
  const tpls = o && snap ? o.templates.filter((x) => x.purpose === snap.purpose) : [];
  const tpl = draft ? tpls.find((x) => x.id === draft.templateId) : undefined;
  const startIso = draft ? new Date(draft.startsAt).toISOString() : "";
  const check = draft
    ? checkCampaign(
        { ...draft, startsAt: Number.isNaN(Date.parse(draft.startsAt)) ? "" : startIso },
        {
          snapshotPurpose: snap?.purpose ?? null,
          template: tpl ? { purpose: tpl.purpose, vars: ["countryName"] } : null,
        },
      )
    : null;
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));
  const noteOf = (id: string) => notes[id] ?? "";
  const noteOk = (id: string) => noteOf(id).trim().length >= 3;

  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-soft" data-campaigns>
      <h3 className="font-bold">{t.title}</h3>
      <p className="mt-1 max-w-prose text-xs leading-5 text-muted-foreground">{t.lead}</p>

      <div className="mt-3" aria-live="polite">
        {q.isLoading || !q.data ? (
          <PanelState pending={!q.isError} failed={q.isError} onRetry={() => void q.refetch()}>
            {null}
          </PanelState>
        ) : !q.data.ok ? (
          <p role="alert" className="text-sm">
            {err(q.data.error)}
          </p>
        ) : q.data.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.none}</p>
        ) : (
          <ul className="divide-y divide-border">
            {q.data.data.map((c) => {
              const can = campaignActions(c);
              return (
                <li key={c.id} className="space-y-2 py-3 text-sm" data-campaign-status={c.status}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{c.name_ar}</span>
                    {c.name_en && (
                      <span className="text-xs text-muted-foreground" dir="ltr">
                        {c.name_en}
                      </span>
                    )}
                    <span className="rounded-full border border-border px-2 py-0.5 text-xs">
                      {t.status[c.status]}
                    </span>
                    {c.auto_paused && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                        {t.autoPaused}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {c.segment_name} · <bdi dir="ltr">{c.template_key}</bdi> v{c.template_version} ·{" "}
                    {t.holdout} {c.holdout_pct} · {t.batchSize} {c.batch_size} / {c.batch_minutes}′
                    · <time dateTime={c.starts_at}>{new Date(c.starts_at).toLocaleString()}</time>
                  </p>
                  {c.paused_reason && (
                    <p className="text-xs">
                      {t.note}: {reason(c.paused_reason)}
                    </p>
                  )}
                  {c.review_note && (
                    <p className="text-xs text-muted-foreground">
                      {t.reviewNote}: {c.review_note}
                    </p>
                  )}
                  {c.mine && (c.status === "in_review" || c.status === "paused") && (
                    <p className="text-xs text-muted-foreground">{t.mine}</p>
                  )}

                  {c.counts.total > 0 && (
                    <dl
                      className="grid grid-cols-3 gap-2 text-xs sm:grid-cols-5"
                      aria-label={t.results}
                    >
                      {COUNT_KEYS.map((k) => (
                        <div key={k} className="rounded-lg border border-border px-2 py-1">
                          <dt className="text-muted-foreground">{t.counts[k]}</dt>
                          <dd className="font-semibold tabular-nums">{c.counts[k]}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  {Object.keys(c.counts.skip_reasons).length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {Object.entries(c.counts.skip_reasons)
                        .map(([k, n]) => `${reason(k)}: ${n}`)
                        .join(" · ")}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-expanded={open === c.id}
                      onClick={() => setOpen(open === c.id ? null : c.id)}
                    >
                      {open === c.id ? t.hidePreview : t.preview}
                    </Button>
                    {can.edit && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setDraft(fromRow(c));
                          setEditingApproved(c.status === "approved");
                        }}
                      >
                        {t.edit}
                      </Button>
                    )}
                    {can.submit && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void run(() => submit({ data: { id: c.id } }))}
                      >
                        {t.submit}
                      </Button>
                    )}
                    {can.approve && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void run(() => approve({ data: { id: c.id, hash: c.config_hash } }))
                        }
                      >
                        {t.approve}
                      </Button>
                    )}
                    {(can.return || can.pause || can.resume || can.cancel) && (
                      <Input
                        className="h-9 max-w-xs"
                        aria-label={t.note}
                        placeholder={t.note}
                        value={noteOf(c.id)}
                        onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                      />
                    )}
                    {can.return && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !noteOk(c.id)}
                        onClick={() =>
                          void run(() => giveBack({ data: { id: c.id, note: noteOf(c.id) } }))
                        }
                      >
                        {t.returnBack}
                      </Button>
                    )}
                    {can.pause && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !noteOk(c.id)}
                        onClick={() =>
                          void run(() => pause({ data: { id: c.id, note: noteOf(c.id) } }))
                        }
                      >
                        {t.pause}
                      </Button>
                    )}
                    {can.resume && (
                      <Button
                        size="sm"
                        disabled={busy || !noteOk(c.id)}
                        onClick={() =>
                          void run(() => resume({ data: { id: c.id, note: noteOf(c.id) } }))
                        }
                      >
                        {t.resume}
                      </Button>
                    )}
                    {can.cancel && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !noteOk(c.id)}
                        onClick={() =>
                          void run(() => stop({ data: { id: c.id, note: noteOf(c.id) } }))
                        }
                      >
                        {t.stop}
                      </Button>
                    )}
                  </div>
                  {open === c.id && <Preview id={c.id} t={t} reason={reason} />}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {!draft ? (
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => {
            setDraft(fresh());
            setEditingApproved(false);
          }}
        >
          {t.add}
        </Button>
      ) : (
        <form
          className="mt-4 space-y-3 rounded-2xl border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (check) return;
            void run(
              () => save({ data: { ...draft, startsAt: startIso } }),
              () => setDraft(null),
            );
          }}
        >
          {editingApproved && (
            <p role="note" className="text-xs font-semibold">
              {t.editWarn}
            </p>
          )}
          {opts.isLoading || !opts.data ? (
            <PanelState
              pending={!opts.isError}
              failed={opts.isError}
              onRetry={() => void opts.refetch()}
            >
              {null}
            </PanelState>
          ) : !o ? (
            <p role="alert" className="text-sm">
              {opts.data.ok ? t.errors.failed : err(opts.data.error)}
            </p>
          ) : o.snapshots.length === 0 || o.templates.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.noOptions}</p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span>{t.nameAr}</span>
              <Input value={draft.nameAr} onChange={(e) => set({ nameAr: e.target.value })} />
            </label>
            <label className="space-y-1 text-xs">
              <span>{t.nameEn}</span>
              <Input
                dir="ltr"
                value={draft.nameEn}
                onChange={(e) => set({ nameEn: e.target.value })}
              />
            </label>
            <label className="space-y-1 text-xs">
              <span>{t.snapshot}</span>
              <select
                className={sel}
                value={draft.snapshotId}
                onChange={(e) => set({ snapshotId: e.target.value, templateId: "" })}
              >
                <option value="">{t.choose}</option>
                {o?.snapshots.map((s) => (
                  <option key={s.snapshot_id} value={s.snapshot_id}>
                    {s.segment_name} · v{s.version} · {s.count} {t.members}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span>{t.template}</span>
              <select
                className={sel}
                value={draft.templateId}
                disabled={!snap}
                onChange={(e) => set({ templateId: e.target.value })}
              >
                <option value="">{t.choose}</option>
                {tpls.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.key} v{x.version}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ["holdoutPct", t.holdout, LIMITS.holdout, 1],
                ["batchSize", t.batchSize, LIMITS.batchSize, 1],
                ["batchMinutes", t.batchMinutes, LIMITS.batchMinutes, 1],
                ["complaintPct", t.complaintPct, LIMITS.complaintPct, 0.01],
                ["bouncePct", t.bouncePct, LIMITS.bouncePct, 0.01],
              ] as const
            ).map(([k, label, [lo, hi], step]) => (
              <label key={k} className="space-y-1 text-xs">
                <span>{label}</span>
                <Input
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  min={lo}
                  max={hi}
                  step={step}
                  value={Number.isNaN(draft[k]) ? "" : draft[k]}
                  onChange={(e) => set({ [k]: num(e.target.value) })}
                />
              </label>
            ))}
            <label className="space-y-1 text-xs">
              <span>{t.startsAt}</span>
              <Input
                type="datetime-local"
                dir="ltr"
                value={draft.startsAt}
                onChange={(e) => set({ startsAt: e.target.value })}
              />
            </label>
          </div>
          {snap && (
            <p className="text-xs text-muted-foreground">
              {snap.count} {t.members} · {holdoutSize(snap.count, draft.holdoutPct || 0)}{" "}
              {t.expectedHoldout}
            </p>
          )}
          <div aria-live="polite" className="text-xs">
            {check && (
              <p role="alert" className="font-semibold">
                {t.errors[check]}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || check !== null}>
              {t.save}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>
              {t.cancel}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

function Preview({
  id,
  t,
  reason,
}: {
  id: string;
  t: (typeof COPY)["ar"];
  reason: (r: string) => string;
}) {
  const fetchPreview = useServerFn(previewCampaign);
  const q = useQuery({
    queryKey: ["cc-campaign-preview", id],
    queryFn: () => fetchPreview({ data: { id } }),
  });
  if (q.isLoading || !q.data)
    return (
      <PanelState pending={!q.isError} failed={q.isError} onRetry={() => void q.refetch()}>
        {null}
      </PanelState>
    );
  if (!q.data.ok)
    return (
      <p role="alert" className="text-xs">
        {t.errors[q.data.error]}
      </p>
    );
  const p = q.data.data;
  return (
    <div className="space-y-2 rounded-xl border border-border p-3 text-xs" data-campaign-preview>
      {p.check && (
        <p role="alert" className="font-semibold">
          {t.errors[campaignError(p.check)]}
        </p>
      )}
      <p className="text-muted-foreground">
        {p.members} {t.members} · {p.holdout} {t.expectedHoldout}
        {p.sample_country && (
          <>
            {" "}
            · {t.sample} <bdi dir="ltr">{p.sample_country}</bdi>
          </>
        )}
      </p>
      <p className="font-semibold">{p.subject_ar}</p>
      <p className="whitespace-pre-wrap leading-5">{p.body_ar}</p>
      <p className="font-semibold" dir="ltr">
        {p.subject_en}
      </p>
      <p className="whitespace-pre-wrap leading-5" dir="ltr">
        {p.body_en}
      </p>
      <p>
        <span className="font-semibold">{t.gateNow}: </span>
        {Object.entries(p.gate_now)
          .map(([k, n]) => `${reason(k)}: ${n}`)
          .join(" · ")}
      </p>
      {p.quiet_now.length > 0 && (
        <p>
          <span className="font-semibold">{t.quietNow}: </span>
          <bdi dir="ltr">{p.quiet_now.join(", ")}</bdi>
        </p>
      )}
    </div>
  );
}
