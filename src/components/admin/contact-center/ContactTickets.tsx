import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { PanelState } from "@/components/admin/PanelState";
import { isBreached, type TicketStatus } from "@/lib/contact-center/tickets";
import { listContactTickets } from "@/lib/contact-center/tickets.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/ContactTickets", {
  ar: {
    title: "تذاكر الجهة",
    lead: "العناوين مقنّعة، ونص الرسائل في عرض التذكرة وحده.",
    none: "لا تذاكر لهذه الجهة.",
    breached: "تجاوز",
    failed: "تعذّر تحميل التذاكر.",
    status: {
      open: "مفتوحة",
      pending: "معلّقة",
      waiting_contact: "بانتظار الجهة",
      resolved: "مغلقة",
      spam: "مزعجة",
    } as Record<TicketStatus, string>,
  },
  en: {
    title: "Contact's tickets",
    lead: "Subjects are masked; message text shows only in the ticket view.",
    none: "No tickets for this contact.",
    breached: "Breached",
    failed: "Could not load the tickets.",
    status: {
      open: "Open",
      pending: "Pending",
      waiting_contact: "Waiting for contact",
      resolved: "Closed",
      spam: "Spam",
    } as Record<TicketStatus, string>,
  },
});

/** تذاكر الجهة في بطاقتها: بلا نص، والحماية لمسؤولها وحده (من القاعدة). */
export function ContactTickets({ id }: { id: string }) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const list = useServerFn(listContactTickets);
  const q = useQuery({
    queryKey: ["cc-contact-tickets", id],
    queryFn: () => list({ data: { id } }),
  });
  const fmt = (s: string) =>
    new Intl.DateTimeFormat(locale === "en" ? "en" : "ar", { dateStyle: "medium" }).format(
      new Date(s),
    );

  return (
    <div className="mt-6" data-contact-tickets>
      <h3 className="font-bold">{t.title}</h3>
      <p className="text-xs text-muted-foreground">{t.lead}</p>
      <div className="mt-2" aria-live="polite">
        {q.isLoading || !q.data ? (
          <PanelState pending={!q.isError} failed={q.isError} onRetry={() => void q.refetch()}>
            {null}
          </PanelState>
        ) : !q.data.ok ? (
          <p role="alert" className="text-sm">
            {t.failed}
          </p>
        ) : q.data.data.length === 0 ? (
          <p className="text-sm">{t.none}</p>
        ) : (
          <ul className="divide-y divide-border text-sm">
            {q.data.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2" data-ticket={r.id}>
                <time dateTime={r.created_at} className="text-xs text-muted-foreground">
                  {fmt(r.created_at)}
                </time>
                <span className="flex-1">{r.subject_masked ?? "—"}</span>
                <span className="text-xs">{t.status[r.status]}</span>
                {isBreached(r.breach) && (
                  <span className="rounded-full border border-destructive px-2 py-0.5 text-xs text-destructive">
                    {t.breached}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
