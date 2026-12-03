import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  REPLY_MAX,
  hasTemplateVariable,
  ticketError,
  type SavedReply,
  type TicketError,
} from "@/lib/contact-center/tickets";
import {
  archiveSavedReply,
  listSavedReplies,
  saveSavedReply,
} from "@/lib/contact-center/tickets.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/SavedReplies", {
  ar: {
    title: "الردود الجاهزة",
    lead: "نصوص مشتركة تُدرج في الرد الحرّ ثم تُراجع قبل الإرسال، بلا متغيرات قالب. العامة يكتبها المدير، وردود الدولة يكتبها مشرفها.",
    none: "لا ردود جاهزة بعد.",
    general: "عام",
    name: "العنوان",
    bodyAr: "النص العربي",
    bodyEn: "النص الإنجليزي (اختياري)",
    country: "رمز الدولة (فارغ للعام)",
    add: "أضف رداً جاهزاً",
    save: "احفظ",
    edit: "عدّل",
    cancel: "إلغاء",
    archive: "أرشف",
    saved: "حُفظ.",
    noVars: "بلا متغيرات قالب ({{ }}).",
    errors: {
      forbidden: "دورك لا يسمح بتحرير هذا الرد.",
      bad_input: "راجع العنوان والنص والدولة.",
      not_found: "غير موجود.",
      failed: "تعذّر الطلب.",
    } as Partial<Record<TicketError, string>>,
  },
  en: {
    title: "Saved replies",
    lead: "Shared texts inserted into a free text reply and reviewed before sending, with no template variables. Admins write general ones; a country supervisor writes that country's.",
    none: "No saved replies yet.",
    general: "General",
    name: "Title",
    bodyAr: "Arabic text",
    bodyEn: "English text (optional)",
    country: "Country code (empty for general)",
    add: "Add a saved reply",
    save: "Save",
    edit: "Edit",
    cancel: "Cancel",
    archive: "Archive",
    saved: "Saved.",
    noVars: "No template variables ({{ }}).",
    errors: {
      forbidden: "Your role cannot edit this reply.",
      bad_input: "Check the title, text and country.",
      not_found: "Not found.",
      failed: "The request failed.",
    } as Partial<Record<TicketError, string>>,
  },
});

type Draft = {
  id: string | null;
  title: string;
  body_ar: string;
  body_en: string;
  country: string;
};
const EMPTY: Draft = { id: null, title: "", body_ar: "", body_en: "", country: "" };

/** إدارة الردود الجاهزة. من لا يملك التحرير يرى القائمة فقط. */
export default function SavedReplies() {
  const t = useCopy(COPY);
  const qc = useQueryClient();
  const list = useServerFn(listSavedReplies);
  const save = useServerFn(saveSavedReply);
  const archive = useServerFn(archiveSavedReply);
  const q = useQuery({ queryKey: ["cc-saved-replies"], queryFn: () => list() });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const err = (e: TicketError) => t.errors[e] ?? t.errors.failed ?? "";

  const run = async (fn: () => Promise<{ ok: true } | { ok: false; error: TicketError }>) => {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) return void toast.error(err(ticketError(r.error)));
      toast.success(t.saved);
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ["cc-saved-replies"] });
    } catch {
      toast.error(t.errors.failed ?? "");
    } finally {
      setBusy(false);
    }
  };

  const edit = (r: SavedReply) =>
    setDraft({
      id: r.id,
      title: r.title,
      body_ar: r.body_ar,
      body_en: r.body_en ?? "",
      country: r.country ?? "",
    });

  const vars = draft ? hasTemplateVariable(draft.body_ar + draft.body_en) : false;
  const valid =
    draft !== null &&
    draft.title.trim().length >= 2 &&
    draft.body_ar.trim() !== "" &&
    !vars &&
    /^([A-Z]{2})?$/.test(draft.country);

  return (
    <section
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      data-saved-replies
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
          <p className="text-sm">{t.none}</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {q.data.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="flex-1 font-semibold">{r.title}</span>
                <span className="text-xs text-muted-foreground" dir="ltr">
                  {r.country ?? t.general}
                </span>
                {r.can_edit && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => edit(r)}
                    >
                      {t.edit}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      disabled={busy}
                      onClick={() => void run(() => archive({ data: { id: r.id } }))}
                    >
                      {t.archive}
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {q.data?.ok &&
        (draft === null ? (
          <Button
            size="sm"
            variant="outline"
            className="mt-3 min-h-11"
            onClick={() => setDraft(EMPTY)}
          >
            {t.add}
          </Button>
        ) : (
          <div className="mt-4 grid gap-2">
            <Input
              value={draft.title}
              maxLength={80}
              aria-label={t.name}
              placeholder={t.name}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
            <Textarea
              value={draft.body_ar}
              maxLength={REPLY_MAX}
              aria-label={t.bodyAr}
              placeholder={t.bodyAr}
              aria-invalid={vars}
              onChange={(e) => setDraft({ ...draft, body_ar: e.target.value })}
            />
            <Textarea
              dir="ltr"
              value={draft.body_en}
              maxLength={REPLY_MAX}
              aria-label={t.bodyEn}
              placeholder={t.bodyEn}
              aria-invalid={vars}
              onChange={(e) => setDraft({ ...draft, body_en: e.target.value })}
            />
            <p className={`text-xs ${vars ? "text-destructive" : "text-muted-foreground"}`}>
              {t.noVars}
            </p>
            <Input
              dir="ltr"
              value={draft.country}
              maxLength={2}
              aria-label={t.country}
              placeholder={t.country}
              onChange={(e) => setDraft({ ...draft, country: e.target.value.toUpperCase() })}
            />
            <div className="flex gap-2">
              <Button
                className="min-h-11"
                disabled={busy || !valid}
                onClick={() =>
                  void run(() =>
                    save({
                      data: {
                        id: draft.id,
                        title: draft.title,
                        body_ar: draft.body_ar,
                        body_en: draft.body_en.trim() || null,
                        country: draft.country || null,
                      },
                    }),
                  )
                }
              >
                {t.save}
              </Button>
              <Button variant="outline" className="min-h-11" onClick={() => setDraft(null)}>
                {t.cancel}
              </Button>
            </div>
          </div>
        ))}
    </section>
  );
}
