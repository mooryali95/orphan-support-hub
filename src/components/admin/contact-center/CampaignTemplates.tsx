import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ToneCategory } from "@/lib/comms/tone";
import {
  TEMPLATE_LEVELS,
  TEMPLATE_PURPOSES,
  TEMPLATE_VARS,
  checkTemplate,
  previewText,
  templateError,
  toneOf,
  type TemplateDraft,
  type TemplateError,
  type TemplateRow,
} from "@/lib/contact-center/templates";
import {
  approveTemplate,
  listTemplates,
  returnTemplate,
  saveTemplate,
  submitTemplate,
} from "@/lib/contact-center/templates.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/CampaignTemplates", {
  ar: {
    title: "قوالب الحملات",
    lead: "كل قالب بنسخ مرقّمة. يكتبه مدير ويعتمده مدير آخر لم يكتب أي نسخة منه ولم يرسلها للاعتماد، بعد مراجعة أخلاقية. أي تعديل بعد الاعتماد يبطله ويفتح نسخة جديدة. مدقّق النبرة يمنع الإرسال للاعتماد إن وجد استعجالاً أو ندرة زائفة أو إثارة ذنب أو تشهيراً أو تصويراً للطفل يستغل ضعفه.",
    none: "لا قوالب بعد.",
    add: "قالب جديد",
    key: "المفتاح (حروف لاتينية صغيرة وأرقام و _)",
    purpose: "الغرض",
    level: "أدنى مستوى إفصاح للمستلم",
    vars: "المتغيرات المسموحة",
    childVar: "متغير طفل: للخدمة والأثر وحدهما، ولكافل مخوّل",
    subjectAr: "الموضوع بالعربية",
    bodyAr: "النص بالعربية",
    subjectEn: "الموضوع بالإنجليزية",
    bodyEn: "النص بالإنجليزية",
    preview: "معاينة بقيم مثال",
    toneOk: "مدقّق النبرة: لا شيء.",
    toneFlags: "مدقّق النبرة وجد عبارات يجب تغييرها قبل الإرسال للاعتماد:",
    save: "احفظ مسودة",
    cancel: "إلغاء",
    edit: "عدّل",
    submit: "أرسل للاعتماد",
    approve: "اعتمد",
    returnBack: "أعد إلى المؤلف",
    note: "ملاحظة الإعادة",
    ethics: "راجعت القالب مراجعة أخلاقية: لا ضغط ولا ذنب ولا صورة طفل في طلب دعم، وصدق في الأثر.",
    editedByYou: "حرّرت هذا القالب أو أرسلته، فيعتمده مدير آخر.",
    editWarn: "هذا القالب معتمد. الحفظ يبطل اعتماده ويفتح نسخة جديدة تحتاج اعتماداً من جديد.",
    saved: "حُفظ.",
    submitted: "أُرسل للاعتماد.",
    approved: "اعتُمد.",
    returned: "أُعيد إلى المؤلف.",
    version: "نسخة",
    reviewNote: "ملاحظة المراجع",
    status: {
      draft: "مسودة",
      in_review: "قيد الاعتماد",
      approved: "معتمد",
      void: "مبطل",
    } as Record<TemplateRow["status"], string>,
    purposes: {
      service: "الخدمة",
      impact: "الأثر",
      fundraising: "دعوات الدعم",
      survey: "الاستبيانات",
      partner: "الشركاء",
    } as Record<string, string>,
    levels: {
      anonymous: "أي مستلم",
      guest_unclaimed: "ضيف لم يربط دعمه",
      partner: "شريك",
      member: "عضو",
      authorized_sponsor: "كافل مخوّل",
    } as Record<string, string>,
    tone: {
      urgency: "استعجال",
      scarcity: "ندرة زائفة",
      guilt: "إثارة ذنب",
      shame: "تشهير",
      exploitation: "تصوير يستغل ضعف الطفل",
    } as Record<ToneCategory, string>,
    errors: {
      forbidden: "القوالب للمدير وحده.",
      bad_key: "راجع المفتاح.",
      bad_purpose: "الغرض غير مسموح.",
      bad_level: "هذا المستوى لا يصلح لهذا الغرض.",
      bad_text: "راجع طول النصوص وشكل المتغيرات.",
      unknown_var: "متغير خارج القائمة المسموحة.",
      undeclared_var: "في النص متغير لم يُختر.",
      child_var_purpose: "متغير الطفل للخدمة والأثر وحدهما.",
      level_too_low: "متغير يحتاج مستوى إفصاح أعلى من مستوى القالب.",
      tone_flagged: "مدقّق النبرة وجد عبارة ضغط، فلا يُرسل للاعتماد.",
      not_found: "غير موجود.",
      bad_state: "حالة القالب تغيّرت. حدّث القائمة.",
      four_eyes: "من كتب أي نسخة أو أرسلها لا يعتمدها.",
      stale: "تغيّر المحتوى بعد أن رأيته. حدّث القائمة وراجعه من جديد.",
      ethics_ack_required: "أقرّ بالمراجعة الأخلاقية أولاً.",
      note_required: "اكتب ملاحظة الإعادة.",
      failed: "تعذّر الطلب.",
    } as Record<TemplateError, string>,
  },
  en: {
    title: "Campaign templates",
    lead: "Each template has numbered versions. One admin writes it and another admin who wrote no version of it and did not submit it approves it, after an ethics review. Any edit after approval voids it and opens a new version. The tone checker blocks submission when it finds urgency, false scarcity, guilt, shame or framing that exploits a child's vulnerability.",
    none: "No templates yet.",
    add: "New template",
    key: "Key (lower case Latin letters, digits and _)",
    purpose: "Purpose",
    level: "Minimum recipient disclosure level",
    vars: "Allowed variables",
    childVar: "Child variable: service and impact only, for an authorized sponsor",
    subjectAr: "Arabic subject",
    bodyAr: "Arabic body",
    subjectEn: "English subject",
    bodyEn: "English body",
    preview: "Preview with sample values",
    toneOk: "Tone checker: nothing found.",
    toneFlags: "The tone checker found phrases to change before submitting:",
    save: "Save draft",
    cancel: "Cancel",
    edit: "Edit",
    submit: "Submit for approval",
    approve: "Approve",
    returnBack: "Return to author",
    note: "Return note",
    ethics:
      "I reviewed this template for ethics: no pressure, no guilt, no child photo in an appeal, and honest about impact.",
    editedByYou: "You edited or submitted this template, so another admin approves it.",
    editWarn:
      "This template is approved. Saving voids the approval and opens a new version that needs approval again.",
    saved: "Saved.",
    submitted: "Submitted for approval.",
    approved: "Approved.",
    returned: "Returned to the author.",
    version: "version",
    reviewNote: "Reviewer note",
    status: {
      draft: "Draft",
      in_review: "In review",
      approved: "Approved",
      void: "Void",
    } as Record<TemplateRow["status"], string>,
    purposes: {
      service: "Service",
      impact: "Impact",
      fundraising: "Fundraising",
      survey: "Surveys",
      partner: "Partners",
    } as Record<string, string>,
    levels: {
      anonymous: "Any recipient",
      guest_unclaimed: "Guest not yet linked",
      partner: "Partner",
      member: "Member",
      authorized_sponsor: "Authorized sponsor",
    } as Record<string, string>,
    tone: {
      urgency: "Urgency",
      scarcity: "False scarcity",
      guilt: "Guilt",
      shame: "Shame",
      exploitation: "Exploits a child's vulnerability",
    } as Record<ToneCategory, string>,
    errors: {
      forbidden: "Templates are for admins only.",
      bad_key: "Check the key.",
      bad_purpose: "Purpose not allowed.",
      bad_level: "This level does not fit this purpose.",
      bad_text: "Check text lengths and variable syntax.",
      unknown_var: "A variable outside the allowed list.",
      undeclared_var: "The text uses a variable that is not selected.",
      child_var_purpose: "Child variables are for service and impact only.",
      level_too_low: "A variable needs a higher disclosure level than the template.",
      tone_flagged: "The tone checker found a pressure phrase, so it cannot be submitted.",
      not_found: "Not found.",
      bad_state: "The template state changed. Refresh the list.",
      four_eyes: "Whoever wrote or submitted any version cannot approve it.",
      stale: "The content changed after you saw it. Refresh and review again.",
      ethics_ack_required: "Confirm the ethics review first.",
      note_required: "Write a return note.",
      failed: "The request failed.",
    } as Record<TemplateError, string>,
  },
});

const EMPTY: TemplateDraft = {
  key: "",
  purpose: "impact",
  minLevel: "anonymous",
  vars: [],
  subjectAr: "",
  bodyAr: "",
  subjectEn: "",
  bodyEn: "",
};

const fromRow = (r: TemplateRow): TemplateDraft => ({
  key: r.key,
  purpose: r.purpose,
  minLevel: r.min_level,
  vars: r.vars,
  subjectAr: r.subject_ar,
  bodyAr: r.body_ar,
  subjectEn: r.subject_en,
  bodyEn: r.body_en,
});

const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm";

/** قوالب الحملات: المسودة والإرسال والاعتماد بالعينين، والقاعدة تفحص كل خطوة. */
export default function CampaignTemplates() {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const list = useServerFn(listTemplates);
  const save = useServerFn(saveTemplate);
  const submit = useServerFn(submitTemplate);
  const approve = useServerFn(approveTemplate);
  const giveBack = useServerFn(returnTemplate);
  const q = useQuery({ queryKey: ["cc-templates"], queryFn: () => list() });
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [editingApproved, setEditingApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const err = (e: string) => t.errors[templateError(e)];

  async function run<T>(
    fn: () => Promise<{ ok: true; data: T } | { ok: false; error: TemplateError }>,
    done: string,
    after?: () => void,
  ) {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) return void toast.error(err(r.error));
      toast.success(done);
      after?.();
      await qc.invalidateQueries({ queryKey: ["cc-templates"] });
    } catch {
      toast.error(t.errors.failed);
    } finally {
      setBusy(false);
    }
  }

  const check = draft ? checkTemplate(draft) : null;
  const flags = draft ? toneOf(draft) : [];
  const set = (patch: Partial<TemplateDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  return (
    <section
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      data-campaign-templates
    >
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
            {q.data.data.map((r) => (
              <li key={r.id} className="space-y-2 py-3 text-sm" data-template-status={r.status}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold" dir="ltr">
                    {r.key}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t.version} {r.version} · {t.purposes[r.purpose]} · {t.levels[r.min_level]}
                  </span>
                  <span className="rounded-full border border-border px-2 py-0.5 text-xs">
                    {t.status[r.status]}
                  </span>
                  {(r.status === "draft" || r.status === "approved") && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="ms-auto"
                      disabled={busy}
                      onClick={() => {
                        setDraft(fromRow(r));
                        setEditingApproved(r.status === "approved");
                      }}
                    >
                      {t.edit}
                    </Button>
                  )}
                  {r.status === "draft" && (
                    <Button
                      size="sm"
                      disabled={busy || toneOf(fromRow(r)).length > 0}
                      onClick={() => void run(() => submit({ data: { id: r.id } }), t.submitted)}
                    >
                      {t.submit}
                    </Button>
                  )}
                </div>
                <p className="text-xs">
                  <span className="font-semibold">{r.subject_ar}</span>{" "}
                  <span className="text-muted-foreground" dir="ltr">
                    {r.subject_en}
                  </span>
                </p>
                {r.review_note && (
                  <p className="text-xs text-muted-foreground">
                    {t.reviewNote}: {r.review_note}
                  </p>
                )}
                {r.status === "in_review" &&
                  (r.i_edited ? (
                    <p className="text-xs text-muted-foreground">{t.editedByYou}</p>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-border p-3">
                      <p className="whitespace-pre-wrap text-xs leading-5">
                        {previewText(r.body_ar)}
                      </p>
                      <p className="whitespace-pre-wrap text-xs leading-5" dir="ltr">
                        {previewText(r.body_en)}
                      </p>
                      <label className="flex items-start gap-2 text-xs">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={ack[r.id] === true}
                          onChange={(e) => setAck((a) => ({ ...a, [r.id]: e.target.checked }))}
                        />
                        {t.ethics}
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          disabled={busy || ack[r.id] !== true}
                          onClick={() =>
                            void run(
                              () =>
                                approve({
                                  data: { id: r.id, hash: r.content_hash, ethicsAck: true },
                                }),
                              t.approved,
                            )
                          }
                        >
                          {t.approve}
                        </Button>
                        <Input
                          className="h-9 max-w-xs"
                          aria-label={t.note}
                          placeholder={t.note}
                          value={notes[r.id] ?? ""}
                          onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || (notes[r.id] ?? "").trim().length < 3}
                          onClick={() =>
                            void run(
                              () => giveBack({ data: { id: r.id, note: notes[r.id] ?? "" } }),
                              t.returned,
                            )
                          }
                        >
                          {t.returnBack}
                        </Button>
                      </div>
                    </div>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </div>

      {!draft ? (
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => {
            setDraft(EMPTY);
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
              () => save({ data: draft }),
              t.saved,
              () => setDraft(null),
            );
          }}
        >
          {editingApproved && (
            <p role="note" className="text-xs font-semibold">
              {t.editWarn}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span>{t.key}</span>
              <Input
                dir="ltr"
                value={draft.key}
                onChange={(e) => set({ key: e.target.value.trim() })}
              />
            </label>
            <label className="space-y-1 text-xs">
              <span>{t.purpose}</span>
              <select
                className={`${sel} w-full`}
                value={draft.purpose}
                onChange={(e) => set({ purpose: e.target.value as TemplateDraft["purpose"] })}
              >
                {TEMPLATE_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {t.purposes[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span>{t.level}</span>
              <select
                className={`${sel} w-full`}
                value={draft.minLevel}
                onChange={(e) => set({ minLevel: e.target.value as TemplateDraft["minLevel"] })}
              >
                {TEMPLATE_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {t.levels[l]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="space-y-1 text-xs">
            <legend>{t.vars}</legend>
            <div className="flex flex-wrap gap-3">
              {Object.entries(TEMPLATE_VARS).map(([v, spec]) => (
                <label
                  key={v}
                  className="flex items-center gap-1"
                  title={spec.child ? t.childVar : t.levels[spec.level]}
                >
                  <input
                    type="checkbox"
                    checked={draft.vars.includes(v)}
                    onChange={(e) =>
                      set({
                        vars: e.target.checked
                          ? [...draft.vars, v]
                          : draft.vars.filter((x) => x !== v),
                      })
                    }
                  />
                  <code dir="ltr">{`{{${v}}}`}</code>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span>{t.subjectAr}</span>
              <Input value={draft.subjectAr} onChange={(e) => set({ subjectAr: e.target.value })} />
            </label>
            <label className="space-y-1 text-xs">
              <span>{t.subjectEn}</span>
              <Input
                dir="ltr"
                value={draft.subjectEn}
                onChange={(e) => set({ subjectEn: e.target.value })}
              />
            </label>
            <label className="space-y-1 text-xs">
              <span>{t.bodyAr}</span>
              <Textarea
                rows={6}
                value={draft.bodyAr}
                onChange={(e) => set({ bodyAr: e.target.value })}
              />
            </label>
            <label className="space-y-1 text-xs">
              <span>{t.bodyEn}</span>
              <Textarea
                dir="ltr"
                rows={6}
                value={draft.bodyEn}
                onChange={(e) => set({ bodyEn: e.target.value })}
              />
            </label>
          </div>

          <div aria-live="polite" className="space-y-1 text-xs">
            {check && (
              <p role="alert" className="font-semibold">
                {t.errors[check]}
              </p>
            )}
            {flags.length === 0 ? (
              <p className="text-muted-foreground">{t.toneOk}</p>
            ) : (
              <div role="alert" data-tone-flags>
                <p className="font-semibold">{t.toneFlags}</p>
                <ul className="list-inside list-disc">
                  {flags.map((f) => (
                    <li key={f.phrase}>
                      «{f.phrase}» · {t.tone[f.category]}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <details className="text-xs">
            <summary>{t.preview}</summary>
            <p className="mt-2 font-semibold">{previewText(draft.subjectAr)}</p>
            <p className="whitespace-pre-wrap leading-5">{previewText(draft.bodyAr)}</p>
            <p className="mt-2 font-semibold" dir="ltr">
              {previewText(draft.subjectEn)}
            </p>
            <p className="whitespace-pre-wrap leading-5" dir="ltr">
              {previewText(draft.bodyEn)}
            </p>
          </details>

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
