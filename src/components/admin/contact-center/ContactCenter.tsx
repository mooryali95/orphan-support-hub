import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ContactTickets } from "@/components/admin/contact-center/ContactTickets";
import { DataRights } from "@/components/admin/contact-center/DataRights";
import { SameAddress } from "@/components/admin/contact-center/SameAddress";
import { SampleMark } from "@/components/admin/contact-center/SampleMark";
import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  REPLY_DAILY_CAP,
  REVEAL_DAILY_CAP,
  replyOutcome,
  type ContactCard,
  type ErrorCode,
  type TimelineItem,
} from "@/lib/contact-center/admin";
import {
  addContactNote,
  getContactTimeline,
  listServiceTemplates,
  revealContactEmail,
  searchContacts,
  sendContactReply,
} from "@/lib/contact-center/admin.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/ContactCenter", {
  ar: {
    title: "الجهات",
    lead: "ابحث ببريد كامل أو برمز بلد. البريد يظهر مقنّعاً، والجهة خارج نطاقك لا تظهر. لا يُعرض هنا اسم طفل ولا صورته ولا معرّفه.",
    email: "البريد كاملاً",
    country: "البلد (حرفان)",
    search: "ابحث",
    invalid: "اكتب بريداً كاملاً أو رمز بلد من حرفين، بلا محارف بدل.",
    none: "لا جهة تطابق في نطاقك.",
    notFound: "غير موجود.",
    failed: "تعذّر الطلب.",
    forbidden: "دورك لا يسمح بهذا الإجراء.",
    timeline: "الجدول الزمني",
    empty: "لا شيء بعد.",
    message: "رسالة",
    payment: "دفع",
    claim: "ربط بحساب",
    consent: "موافقة",
    note: "ملاحظة داخلية",
    notes: "ملاحظة داخلية (لا تُرسل أبداً)",
    addNote: "أضف الملاحظة",
    reply: "رد فردي من قالب خدمة",
    replyLead: (n: number) =>
      `يمر الرد ببوابة الإرسال: الإيقاف وقفل البريد يغلبان. ${n} ردود للجهة في اليوم.`,
    send: "أرسل الرد",
    queued: "الرد في طابور البريد.",
    notSent: (r: string) => `لم يُرسل. سبب البوابة: ${r}`,
    replyCap: "بلغت الجهة حد الردود اليومي.",
    reveal: "كشف البريد",
    revealLead: (n: number) =>
      `يُكتب الكشف في التدقيق بسببك وبهاش البريد. ${n} كشوف لكل مستخدم في اليوم.`,
    reason: "سبب الكشف (خمسة أحرف على الأقل)",
    revealBtn: "اكشف",
    revealCap: "بلغت حد الكشف اليومي.",
    noAddress: "لا بريد محفوظ لهذه الجهة.",
    saved: "حُفظ.",
    close: "إغلاق",
    open: "افتح",
    kinds: {
      member: "عضو",
      guest: "ضيف",
      lead: "مهتم",
      partner: "شريك",
      past_donor: "داعم سابق",
    } as Record<string, string>,
  },
  en: {
    title: "Contacts",
    lead: "Search by a full email or a country code. Emails are masked, and a contact outside your scope does not appear. No child name, photo or id is shown here.",
    email: "Full email",
    country: "Country (two letters)",
    search: "Search",
    invalid: "Enter a full email or a two letter country code, without wildcards.",
    none: "No contact matches in your scope.",
    notFound: "Not found.",
    failed: "The request failed.",
    forbidden: "Your role does not allow this action.",
    timeline: "Timeline",
    empty: "Nothing yet.",
    message: "Message",
    payment: "Payment",
    claim: "Linked to an account",
    consent: "Consent",
    note: "Internal note",
    notes: "Internal note (never sent)",
    addNote: "Add note",
    reply: "One to one reply from a service template",
    replyLead: (n: number) =>
      `The reply passes the send gate: stops and the email hold always win. ${n} replies per contact per day.`,
    send: "Send reply",
    queued: "The reply is in the email queue.",
    notSent: (r: string) => `Not sent. Gate reason: ${r}`,
    replyCap: "This contact reached the daily reply limit.",
    reveal: "Reveal email",
    revealLead: (n: number) =>
      `Each reveal is audited with your reason and the email hash. ${n} reveals per user per day.`,
    reason: "Reason for revealing (at least five characters)",
    revealBtn: "Reveal",
    revealCap: "You reached the daily reveal limit.",
    noAddress: "No email is stored for this contact.",
    saved: "Saved.",
    close: "Close",
    open: "Open",
    kinds: {
      member: "Member",
      guest: "Guest",
      lead: "Lead",
      partner: "Partner",
      past_donor: "Former supporter",
    } as Record<string, string>,
  },
});

type T = (typeof COPY)["ar"];

function errorText(t: T, e: ErrorCode): string {
  if (e === "not_found") return t.notFound;
  if (e === "forbidden") return t.forbidden;
  if (e === "reply_cap") return t.replyCap;
  if (e === "reveal_cap") return t.revealCap;
  if (e === "no_address" || e === "cc_no_address") return t.noAddress;
  if (e === "bad_email") return t.invalid;
  return t.failed;
}

/** وظيفة «التواصل»: بحث مقنّع، وبطاقة جهة بجدولها الزمني، وملاحظات، ورد فردي، وكشف مدقَّق. */
export default function ContactCenter() {
  const t = useCopy(COPY);
  const search = useServerFn(searchContacts);
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("");
  const [results, setResults] = useState<ContactCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await search({
        data: { email: email || undefined, country: country || undefined },
      });
      if (r.ok) setResults(r.data);
      else {
        setResults(null);
        setError(errorText(t, r.error));
      }
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-8 space-y-6" data-contact-center>
      <div className="rounded-3xl border border-border bg-card p-6 shadow-soft">
        <h2 className="font-display text-xl font-bold">{t.title}</h2>
        <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{t.lead}</p>
        <form className="mt-4 grid gap-2 sm:grid-cols-[2fr_1fr_auto]" onSubmit={submit}>
          <Input
            dir="ltr"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label={t.email}
            placeholder={t.email}
          />
          <Input
            dir="ltr"
            value={country}
            maxLength={2}
            onChange={(e) => setCountry(e.target.value)}
            aria-label={t.country}
            placeholder={t.country}
          />
          <Button type="submit" disabled={busy}>
            {t.search}
          </Button>
        </form>
        {error && (
          <p className="mt-3 text-sm" role="alert">
            {error}
          </p>
        )}
        {results && results.length === 0 && <p className="mt-4 text-sm">{t.none}</p>}
        {results && results.length > 0 && (
          <ul className="mt-4 divide-y divide-border" aria-live="polite">
            {results.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3" data-contact={c.id}>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                  {t.kinds[c.kind] ?? c.kind}
                </span>
                <bdi dir="ltr" className="min-w-0 break-all">
                  {c.email_masked ?? ""}
                </bdi>
                <span className="text-sm text-muted-foreground">{c.country ?? ""}</span>
                <SameAddress contact={c} />
                <Button
                  size="sm"
                  variant="outline"
                  className="ms-auto min-h-11"
                  onClick={() => setOpen(open === c.id ? null : c.id)}
                  aria-expanded={open === c.id}
                >
                  {open === c.id ? t.close : t.open}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {open && <ContactPanel key={open} id={open} onOpen={setOpen} />}
    </section>
  );
}

function ContactPanel({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const qc = useQueryClient();
  const fetchTimeline = useServerFn(getContactTimeline);
  const fetchTemplates = useServerFn(listServiceTemplates);
  const note = useServerFn(addContactNote);
  const reply = useServerFn(sendContactReply);
  const reveal = useServerFn(revealContactEmail);
  const key = ["cc-timeline", id];
  const tl = useQuery({ queryKey: key, queryFn: () => fetchTimeline({ data: { id } }) });
  const tpl = useQuery({ queryKey: ["cc-templates"], queryFn: () => fetchTemplates() });
  const [noteText, setNoteText] = useState("");
  const [template, setTemplate] = useState("");
  const [reason, setReason] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch {
      toast.error(t.failed);
    } finally {
      setBusy(false);
    }
  };

  if (tl.data && !tl.data.ok) {
    return (
      <p className="rounded-3xl border border-border bg-card p-6 text-sm" role="alert">
        {errorText(t, tl.data.error)}
      </p>
    );
  }
  const data = tl.data?.ok ? tl.data.data : null;
  const templates = tpl.data?.ok ? tpl.data.data : [];

  return (
    <div className="rounded-3xl border border-border bg-card p-6 shadow-soft" data-contact-panel>
      <PanelState
        pending={tl.isPending}
        failed={tl.isError}
        onRetry={() => void tl.refetch()}
        empty={false}
        emptyTitle=""
        emptyNext=""
      >
        {null}
      </PanelState>
      {data && (
        <>
          <p className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {t.kinds[data.contact.kind] ?? data.contact.kind}
            </span>
            <bdi dir="ltr" className="break-all font-bold">
              {shown ?? data.contact.email_masked ?? ""}
            </bdi>
            <span className="text-sm text-muted-foreground">
              {[data.contact.country, data.contact.lifecycle].filter(Boolean).join(" · ")}
            </span>
          </p>
          <SameAddress contact={data.contact} onOpen={onOpen} />

          <ContactTickets id={id} />
          <SampleMark id={id} />
          <DataRights id={id} />

          <h3 className="mt-6 font-bold">{t.timeline}</h3>
          {data.items.length === 0 && <p className="mt-2 text-sm">{t.empty}</p>}
          <ol className="mt-3 space-y-2 text-sm">
            {data.items.map((it, i) => (
              <li key={i} className="flex gap-3" data-item={it.type}>
                <time
                  className="shrink-0 tabular-nums text-muted-foreground"
                  dateTime={it.at}
                  dir="ltr"
                >
                  {it.at.slice(0, 10)}
                </time>
                <span className="min-w-0 break-words">{describe(t, it, locale)}</span>
              </li>
            ))}
          </ol>

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <div>
              <h3 className="font-bold">{t.notes}</h3>
              <Textarea
                className="mt-2"
                value={noteText}
                maxLength={2000}
                onChange={(e) => setNoteText(e.target.value)}
                aria-label={t.notes}
              />
              <Button
                size="sm"
                className="mt-2 min-h-11"
                disabled={busy || noteText.trim().length === 0}
                onClick={() =>
                  void act(async () => {
                    const r = await note({ data: { id, body: noteText.trim() } });
                    if (!r.ok) return void toast.error(errorText(t, r.error));
                    setNoteText("");
                    toast.success(t.saved);
                    await qc.invalidateQueries({ queryKey: key });
                  })
                }
              >
                {t.addNote}
              </Button>
            </div>

            <div>
              <h3 className="font-bold">{t.reply}</h3>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {t.replyLead(REPLY_DAILY_CAP)}
              </p>
              <select
                className="mt-2 min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={template}
                onChange={(e) => setTemplate(e.target.value)}
                aria-label={t.reply}
              >
                <option value="" />
                {templates.map((x) => (
                  <option key={x.key} value={x.key}>
                    {locale === "en" ? x.title_en : x.title_ar}
                  </option>
                ))}
              </select>
              {template && (
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {(() => {
                    const x = templates.find((y) => y.key === template);
                    return x ? (data.contact.locale === "en" ? x.body_en : x.body_ar) : null;
                  })()}
                </p>
              )}
              <Button
                size="sm"
                className="mt-2 min-h-11"
                disabled={busy || !template}
                onClick={() =>
                  void act(async () => {
                    const r = await reply({ data: { id, template } });
                    if (!r.ok) return void toast.error(errorText(t, r.error));
                    const o = replyOutcome(r.data);
                    if (o.queued) toast.success(t.queued);
                    else toast.error(t.notSent(o.reason ?? ""));
                    await qc.invalidateQueries({ queryKey: key });
                  })
                }
              >
                {t.send}
              </Button>
            </div>

            <div>
              <h3 className="font-bold">{t.reveal}</h3>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {t.revealLead(REVEAL_DAILY_CAP)}
              </p>
              <Input
                className="mt-2"
                value={reason}
                maxLength={300}
                onChange={(e) => setReason(e.target.value)}
                aria-label={t.reason}
                placeholder={t.reason}
              />
              <Button
                size="sm"
                variant="outline"
                className="mt-2 min-h-11"
                disabled={busy || reason.trim().length < 5}
                onClick={() =>
                  void act(async () => {
                    const r = await reveal({ data: { id, reason: reason.trim() } });
                    if (!r.ok) return void toast.error(errorText(t, r.error));
                    setShown(r.data);
                    setReason("");
                  })
                }
              >
                {t.revealBtn}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function describe(t: T, it: TimelineItem, locale: string): string {
  const fmt = (n: number, cur: string) =>
    `${new Intl.NumberFormat(locale === "en" ? "en" : "ar", { maximumFractionDigits: 2 }).format(n)} ${cur}`;
  switch (it.type) {
    case "message":
      return `${t.message}: ${it.title ?? it.purpose ?? it.kind} (${it.state}${it.reason ? `، ${it.reason}` : ""})`;
    case "payment":
      return `${t.payment}: ${fmt(it.amount, it.currency)}، ${it.status}${it.receipt_no ? `، ${it.receipt_no}` : ""}`;
    case "claim":
      return `${t.claim}${it.receipt_no ? `: ${it.receipt_no}` : ""}`;
    case "consent":
      return `${t.consent}: ${it.purpose}، ${it.action} (${it.source})`;
    case "note":
      return `${t.note}: ${it.body}`;
  }
}
