import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  MAX_STEPS,
  checkJourney,
  journeyError,
  stepOffsets,
  type JourneyDraft,
  type JourneyError,
  type JourneyRow,
} from "@/lib/contact-center/journeys";
import {
  approveJourney,
  listJourneys,
  returnJourney,
  saveJourney,
  submitJourney,
} from "@/lib/contact-center/journeys.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/JourneyManager", {
  ar: {
    title: "الرحلات",
    lead: "الرحلة خطوات تبدأ بحدث وتمشي مع الوقت لكل جهة. تعمل مع المطابقة، وكل خطوة تمرّ بالبوابة نفسها فيسري التعليق والإيقاف والموافقة والسقوف. يكتبها مدير ويعتمدها مدير آخر لم يكتب أي نسخة منها ولم يرسلها. رحلتا النظام تنقلان تذكيرات الضيف والإشعار الثاني بعد خروج الطفل بسلوكهما نفسه، ولا تُحرَّران من هنا.",
    none: "لا رحلات بعد.",
    add: "رحلة جديدة",
    system: "نظام",
    key: "المفتاح (حروف لاتينية صغيرة وأرقام و _)",
    nameAr: "الاسم بالعربية",
    nameEn: "الاسم بالإنجليزية",
    trigger: "يبدأ عند",
    steps: "الخطوات",
    stepKey: "مفتاح الخطوة",
    wait: "بعد (ساعات)",
    template: "مفتاح قالب حملة معتمد",
    addStep: "أضف خطوة",
    removeStep: "احذف",
    at: "عند الساعة",
    counts: "نشطة {a} · مكتملة {c} · خرجت {x}",
    reportNote:
      "للكافلين وحدهم: لا يدخل الرحلة إلا من كفالته نشطة لحظة السحب، ويُعاد الفحص قبل كل خطوة، فلا تصل من انتهت كفالته. لا تعمل تحت تعليق البريد.",
    save: "احفظ مسودة",
    cancel: "إلغاء",
    edit: "عدّل",
    submit: "أرسل للاعتماد",
    approve: "اعتمد",
    returnBack: "أعد إلى المؤلف",
    note: "ملاحظة الإعادة",
    ethics: "راجعت الرحلة مراجعة أخلاقية: إيقاعها لا يضغط، وكل خطوة بقالب معتمد، وصدق في الأثر.",
    editedByYou: "حرّرت هذه الرحلة أو أرسلتها، فيعتمدها مدير آخر.",
    editWarn: "هذه الرحلة معتمدة. الحفظ يبطل اعتمادها ويفتح نسخة جديدة تحتاج اعتماداً من جديد.",
    saved: "حُفظت.",
    submitted: "أُرسلت للاعتماد.",
    approved: "اعتُمدت.",
    returned: "أُعيدت إلى المؤلف.",
    version: "نسخة",
    reviewNote: "ملاحظة المراجع",
    status: {
      draft: "مسودة",
      in_review: "قيد الاعتماد",
      approved: "معتمدة",
      void: "مبطلة",
    } as Record<JourneyRow["status"], string>,
    triggers: {
      office_report_published: "نشر تقرير مكتب في بلد الطفل المكفول",
      guest_support_paid: "دفع ضيف لم يربط دعمه بعد",
      child_exit: "انتهاء كفالة بخروج الطفل",
    } as Record<string, string>,
    errors: {
      forbidden: "الرحلات للمدير وحده.",
      bad_key: "راجع المفتاح.",
      system_journey: "هذه رحلة نظام ولا تُحرَّر.",
      bad_trigger: "هذا الحدث غير متاح.",
      bad_text: "راجع الاسمين.",
      bad_steps: "راجع الخطوات: من خطوة إلى خمس، بمفاتيح مختلفة، ومهلة بالساعات حتى 2160.",
      template_not_approved: "قالب خطوة غير معتمد الآن.",
      template_purpose: "غرض القالب يختلف عن غرض الرحلة.",
      template_vars: "قالب الخطوة يستعمل متغيراً غير countryName.",
      not_found: "غير موجودة.",
      bad_state: "حالة الرحلة تغيّرت. حدّث القائمة.",
      four_eyes: "من كتب أي نسخة أو أرسلها لا يعتمدها.",
      stale: "تغيّر المحتوى بعد أن رأيته. حدّث القائمة وراجعه من جديد.",
      ethics_ack_required: "أقرّ بالمراجعة الأخلاقية أولاً.",
      note_required: "اكتب ملاحظة الإعادة.",
      failed: "تعذّر الطلب.",
    } as Record<JourneyError, string>,
  },
  en: {
    title: "Journeys",
    lead: "A journey is a set of steps that starts with an event and moves with time for each contact. It runs with reconcile, and every step passes the same gate, so the hold, stops, consent and caps apply. One admin writes it and another admin who wrote no version of it and did not submit it approves it. The two system journeys carry the guest reminders and the second notice after a child leaves with the same behavior, and are not edited here.",
    none: "No journeys yet.",
    add: "New journey",
    system: "System",
    key: "Key (lower case Latin letters, digits and _)",
    nameAr: "Arabic name",
    nameEn: "English name",
    trigger: "Starts when",
    steps: "Steps",
    stepKey: "Step key",
    wait: "After (hours)",
    template: "Approved campaign template key",
    addStep: "Add step",
    removeStep: "Remove",
    at: "at hour",
    counts: "active {a} · completed {c} · exited {x}",
    reportNote:
      "Sponsors only: only a sponsorship active at the moment of the draw enters, and it is checked again before every step, so it never reaches someone whose sponsorship ended. It does not run while email is on hold.",
    save: "Save draft",
    cancel: "Cancel",
    edit: "Edit",
    submit: "Submit for approval",
    approve: "Approve",
    returnBack: "Return to author",
    note: "Return note",
    ethics:
      "I reviewed this journey for ethics: its rhythm does not pressure, every step uses an approved template, and it is honest about impact.",
    editedByYou: "You edited or submitted this journey, so another admin approves it.",
    editWarn:
      "This journey is approved. Saving voids the approval and opens a new version that needs approval again.",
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
    } as Record<JourneyRow["status"], string>,
    triggers: {
      office_report_published: "An office report is published in the sponsored child's country",
      guest_support_paid: "A guest paid and has not claimed yet",
      child_exit: "A sponsorship ended because the child left",
    } as Record<string, string>,
    errors: {
      forbidden: "Journeys are for admins only.",
      bad_key: "Check the key.",
      system_journey: "This is a system journey and is not edited.",
      bad_trigger: "This event is not available.",
      bad_text: "Check both names.",
      bad_steps:
        "Check the steps: one to five, with different keys, and a wait in hours up to 2160.",
      template_not_approved: "A step template is not approved now.",
      template_purpose: "The template purpose differs from the journey purpose.",
      template_vars: "A step template uses a variable other than countryName.",
      not_found: "Not found.",
      bad_state: "The journey state changed. Refresh the list.",
      four_eyes: "Whoever wrote or submitted any version cannot approve it.",
      stale: "The content changed after you saw it. Refresh and review again.",
      ethics_ack_required: "Confirm the ethics review first.",
      note_required: "Write a return note.",
      failed: "The request failed.",
    } as Record<JourneyError, string>,
  },
});

const EMPTY: JourneyDraft = {
  key: "",
  trigger: "office_report_published",
  nameAr: "",
  nameEn: "",
  steps: [{ key: "first", wait_hours: 0, template_key: "" }],
};

const fromRow = (r: JourneyRow): JourneyDraft => ({
  key: r.key,
  trigger: "office_report_published",
  nameAr: r.name_ar,
  nameEn: r.name_en,
  steps: r.steps.map((s) => ({
    key: s.key,
    wait_hours: s.wait_hours,
    template_key: s.template_key ?? "",
  })),
});

const fill = (s: string, v: Record<string, number>) =>
  s.replace(/\{(\w)\}/g, (_, k: string) => String(v[k] ?? 0));

/** الرحلات: قائمة النسخ وخطواتها وأعداد الالتحاق، والتأليف والاعتماد بالعينين. */
export default function JourneyManager() {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const list = useServerFn(listJourneys);
  const save = useServerFn(saveJourney);
  const submit = useServerFn(submitJourney);
  const approve = useServerFn(approveJourney);
  const giveBack = useServerFn(returnJourney);
  const q = useQuery({ queryKey: ["cc-journeys"], queryFn: () => list() });
  const [draft, setDraft] = useState<JourneyDraft | null>(null);
  const [editingApproved, setEditingApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const err = (e: string) => t.errors[journeyError(e)];

  async function run<T>(
    fn: () => Promise<{ ok: true; data: T } | { ok: false; error: JourneyError }>,
    done: string,
    after?: () => void,
  ) {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) return void toast.error(err(r.error));
      toast.success(done);
      after?.();
      await qc.invalidateQueries({ queryKey: ["cc-journeys"] });
    } catch {
      toast.error(t.errors.failed);
    } finally {
      setBusy(false);
    }
  }

  const check = draft ? checkJourney(draft) : null;
  const set = (patch: Partial<JourneyDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setStep = (i: number, patch: Partial<JourneyDraft["steps"][number]>) =>
    setDraft((d) =>
      d ? { ...d, steps: d.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : d,
    );

  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-soft" data-journeys>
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
            {q.data.data.map((r) => {
              const offs = stepOffsets(r.steps);
              return (
                <li key={r.id} className="space-y-2 py-3 text-sm" data-journey-status={r.status}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{r.name_ar}</span>
                    <span className="text-xs text-muted-foreground" dir="ltr">
                      {r.key}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t.version} {r.version} · {t.triggers[r.trigger] ?? r.trigger}
                    </span>
                    {r.system && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{t.system}</span>
                    )}
                    <span className="rounded-full border border-border px-2 py-0.5 text-xs">
                      {t.status[r.status]}
                    </span>
                    {!r.system && (r.status === "draft" || r.status === "approved") && (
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
                    {!r.system && r.status === "draft" && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void run(() => submit({ data: { id: r.id } }), t.submitted)}
                      >
                        {t.submit}
                      </Button>
                    )}
                  </div>
                  <ol className="space-y-1 text-xs text-muted-foreground">
                    {r.steps.map((s, i) => (
                      <li key={s.key}>
                        <span dir="ltr">{s.key}</span> · {t.at} {offs[i]}
                        {s.template_key && (
                          <>
                            {" "}
                            · <span dir="ltr">{s.template_key}</span>
                          </>
                        )}
                        {s.note && <> · {s.note}</>}
                      </li>
                    ))}
                  </ol>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {fill(t.counts, {
                      a: r.counts.active,
                      c: r.counts.completed,
                      x: r.counts.exited,
                    })}
                  </p>
                  {r.review_note && (
                    <p className="text-xs text-muted-foreground">
                      {t.reviewNote}: {r.review_note}
                    </p>
                  )}
                  {!r.system &&
                    r.status === "in_review" &&
                    (r.i_edited ? (
                      <p className="text-xs text-muted-foreground">{t.editedByYou}</p>
                    ) : (
                      <div className="space-y-2 rounded-xl border border-border p-3">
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
            const data = {
              ...draft,
              steps: draft.steps.map((s) => ({ ...s, template_key: s.template_key ?? "" })),
            };
            void run(
              () => save({ data }),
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
          <p className="text-xs text-muted-foreground">
            {t.trigger}: {t.triggers[draft.trigger]}. {t.reportNote}
          </p>
          <label className="block text-xs">
            {t.key}
            <Input
              dir="ltr"
              className="mt-1"
              value={draft.key}
              disabled={editingApproved}
              onChange={(e) => set({ key: e.target.value.trim() })}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              {t.nameAr}
              <Input
                className="mt-1"
                value={draft.nameAr}
                onChange={(e) => set({ nameAr: e.target.value })}
              />
            </label>
            <label className="block text-xs">
              {t.nameEn}
              <Input
                dir="ltr"
                className="mt-1"
                value={draft.nameEn}
                onChange={(e) => set({ nameEn: e.target.value })}
              />
            </label>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold">{t.steps}</legend>
            {draft.steps.map((s, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[1fr_8rem_1fr_auto] sm:items-end">
                <label className="block text-xs">
                  {t.stepKey}
                  <Input
                    dir="ltr"
                    className="mt-1"
                    value={s.key}
                    onChange={(e) => setStep(i, { key: e.target.value.trim() })}
                  />
                </label>
                <label className="block text-xs">
                  {t.wait}
                  <Input
                    dir="ltr"
                    type="number"
                    min={0}
                    max={2160}
                    className="mt-1"
                    value={s.wait_hours}
                    onChange={(e) => setStep(i, { wait_hours: Number(e.target.value) })}
                  />
                </label>
                <label className="block text-xs">
                  {t.template}
                  <Input
                    dir="ltr"
                    className="mt-1"
                    value={s.template_key ?? ""}
                    onChange={(e) => setStep(i, { template_key: e.target.value.trim() })}
                  />
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={draft.steps.length <= 1}
                  onClick={() => set({ steps: draft.steps.filter((_, j) => j !== i) })}
                >
                  {t.removeStep}
                </Button>
              </div>
            ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={draft.steps.length >= MAX_STEPS}
              onClick={() =>
                set({
                  steps: [
                    ...draft.steps,
                    { key: `step${draft.steps.length + 1}`, wait_hours: 24, template_key: "" },
                  ],
                })
              }
            >
              {t.addStep}
            </Button>
          </fieldset>
          {check && (
            <p role="alert" className="text-xs">
              {t.errors[check]}
            </p>
          )}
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
