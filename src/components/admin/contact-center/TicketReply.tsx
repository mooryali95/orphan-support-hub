import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { listServiceTemplates } from "@/lib/contact-center/admin.functions";
import {
  REPLY_MAX,
  hasTemplateVariable,
  savedReplyText,
  ticketError,
  type TicketError,
} from "@/lib/contact-center/tickets";
import { listSavedReplies, replyTicket } from "@/lib/contact-center/tickets.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/TicketReply", {
  ar: {
    title: "الرد على الجهة",
    lead: "الرد لغرض الخدمة وحده ويمرّ ببوابة الإرسال: تعليق البريد والإيقاف يمنعانه. يحمل عنوان الرد رمزاً يعيد جواب الجهة إلى هذه المحادثة. لا تكتب اسم طفل ولا تفاصيله.",
    modeTemplate: "قالب خدمة",
    modeFree: "نص حرّ",
    template: "القالب",
    pick: "اختر",
    saved: "أدرج رداً جاهزاً",
    body: "نص الرد",
    noVars: "النص الحرّ بلا متغيرات قالب ({{ }}).",
    send: "أرسل الرد",
    queued: "وُضع الرد في طابور البريد.",
    skipped: "لم يُرسل الرد، والسبب:",
    reasons: {
      platform_hold: "البريد معلّق على المنصّة",
      suppressed: "العنوان موقوف (ارتداد أو شكوى أو طلب محو)",
      opted_out: "الجهة أوقفت البريد",
      user_unsubscribed: "الجهة أوقفت البريد",
      erased: "بيانات الجهة محذوفة",
      visibility: "مستوى الإفصاح لا يسمح",
    } as Record<string, string>,
    errors: {
      bad_template: "القالب غير متاح.",
      bad_body: "النص فارغ أو طويل أو فيه متغير قالب.",
      reply_cap: "بلغت التذكرة حدها اليومي من الردود (10).",
      forbidden: "دورك لا يسمح بالرد.",
      ticket_closed: "التذكرة مغلقة.",
      not_found: "غير موجود.",
      failed: "تعذّر الإرسال.",
    } as Partial<Record<TicketError, string>>,
  },
  en: {
    title: "Reply to the contact",
    lead: "Replies are for the service purpose only and pass the send gate: the email hold and stops block them. The reply address carries a token that threads the contact's answer back to this conversation. Do not write a child's name or details.",
    modeTemplate: "Service template",
    modeFree: "Free text",
    template: "Template",
    pick: "Choose",
    saved: "Insert a saved reply",
    body: "Reply text",
    noVars: "Free text carries no template variables ({{ }}).",
    send: "Send reply",
    queued: "The reply is queued for email.",
    skipped: "The reply was not sent. Reason:",
    reasons: {
      platform_hold: "Email is on hold for the platform",
      suppressed: "The address is stopped (bounce, complaint or erasure)",
      opted_out: "The contact stopped email",
      user_unsubscribed: "The contact stopped email",
      erased: "The contact's data is erased",
      visibility: "The disclosure level does not allow it",
    } as Record<string, string>,
    errors: {
      bad_template: "The template is not available.",
      bad_body: "The text is empty, too long or carries a template variable.",
      reply_cap: "This ticket reached its daily reply limit (ten).",
      forbidden: "Your role does not allow replying.",
      ticket_closed: "The ticket is closed.",
      not_found: "Not found.",
      failed: "Sending failed.",
    } as Partial<Record<TicketError, string>>,
  },
});

const selectCls = "min-h-11 rounded-md border border-input bg-background px-3 text-sm";

/** مؤلّف الرد: قالب خدمة أو نص حرّ، والردود الجاهزة تُدرج في النص. */
export function TicketReply({ id, onSent }: { id: string; onSent: () => Promise<void> }) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const uid = useId();
  const qc = useQueryClient();
  const send = useServerFn(replyTicket);
  const fetchTemplates = useServerFn(listServiceTemplates);
  const fetchSaved = useServerFn(listSavedReplies);
  const tpl = useQuery({ queryKey: ["cc-templates"], queryFn: () => fetchTemplates() });
  const saved = useQuery({ queryKey: ["cc-saved-replies"], queryFn: () => fetchSaved() });
  const [mode, setMode] = useState<"template" | "free">("template");
  const [template, setTemplate] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const templates = tpl.data?.ok ? tpl.data.data : [];
  const replies = saved.data?.ok ? saved.data.data : [];
  const preview = templates.find((x) => x.key === template);
  const badVars = hasTemplateVariable(body);
  const ready = mode === "template" ? template !== "" : body.trim() !== "" && !badVars;

  const submit = async () => {
    setBusy(true);
    try {
      const r = await send({
        data: mode === "template" ? { id, template } : { id, body },
      });
      if (!r.ok) return void toast.error(t.errors[ticketError(r.error)] ?? t.errors.failed);
      if (r.data.state === "skipped") {
        toast.error(`${t.skipped} ${t.reasons[r.data.reason ?? ""] ?? r.data.reason ?? ""}`);
      } else {
        toast.success(t.queued);
        setBody("");
        setTemplate("");
      }
      await onSent();
      await qc.invalidateQueries({ queryKey: ["cc-tickets"] });
    } catch {
      toast.error(t.errors.failed ?? "");
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="space-y-3 rounded-xl border border-border p-4" data-ticket-reply>
      <legend className="px-1 font-bold">{t.title}</legend>
      <p className="max-w-prose text-xs leading-5 text-muted-foreground">{t.lead}</p>
      <div className="flex flex-wrap gap-4 text-sm" role="radiogroup">
        {(["template", "free"] as const).map((m) => (
          <label key={m} className="inline-flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name={`${uid}-mode`}
              checked={mode === m}
              onChange={() => setMode(m)}
            />
            {m === "template" ? t.modeTemplate : t.modeFree}
          </label>
        ))}
      </div>
      {mode === "template" ? (
        <>
          <label className="block text-sm">
            {t.template}
            <select
              className={`${selectCls} mt-1 w-full`}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            >
              <option value="">{t.pick}</option>
              {templates.map((x) => (
                <option key={x.key} value={x.key}>
                  {locale === "en" ? x.title_en : x.title_ar}
                </option>
              ))}
            </select>
          </label>
          {preview && (
            <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm leading-6">
              {locale === "en" ? preview.body_en : preview.body_ar}
            </p>
          )}
        </>
      ) : (
        <>
          {replies.length > 0 && (
            <label className="block text-sm">
              {t.saved}
              <select
                className={`${selectCls} mt-1 w-full`}
                value=""
                onChange={(e) => {
                  const r = replies.find((x) => x.id === e.target.value);
                  if (r) setBody(savedReplyText(r, locale));
                }}
              >
                <option value="">{t.pick}</option>
                {replies.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.country ? `${r.title} (${r.country})` : r.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm" htmlFor={`${uid}-body`}>
            {t.body}
          </label>
          <Textarea
            id={`${uid}-body`}
            value={body}
            rows={6}
            maxLength={REPLY_MAX}
            aria-invalid={badVars}
            aria-describedby={`${uid}-vars`}
            onChange={(e) => setBody(e.target.value)}
          />
          <p
            id={`${uid}-vars`}
            className={`text-xs ${badVars ? "text-destructive" : "text-muted-foreground"}`}
          >
            {t.noVars}
          </p>
        </>
      )}
      <Button className="min-h-11" disabled={busy || !ready} onClick={() => void submit()}>
        {t.send}
      </Button>
    </fieldset>
  );
}
