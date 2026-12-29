import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, Inbox, X } from "lucide-react";

import { Failed } from "@/components/admin/overview/parts";
import { Button } from "@/components/ui/button";
import { useDataFn, useDataKey } from "@/lib/data-port";
import { formatDate, isolate } from "@/lib/format";
import { getOrgInbox, moderateMessage } from "@/lib/ledger.functions";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { Name } from "@/components/kit/Name";
import { Skeleton } from "@/components/ui/skeleton";

export const INBOX_COPY = defineCopy("components/org/OrgInbox", {
  ar: {
    title: "ما ينتظرك",
    failed: "تعذّرت قراءة ما ينتظرك",
    failedText: "قد تنتظرك رسائل لا تظهر الآن.",
    retry: "أعد المحاولة",
    moderateFailed: "تعذّرت المراجعة",
    messagesH: "رسائل الكفلاء للأطفال",
    messagesP: "اعتمد ما يصلح أن يقرأه الطفل. لا يظهر اسم الكافل للطفل.",
    to: "إلى",
    approve: "اعتماد",
    reject: "رفض",
    approveFor: (n: string) => `اعتماد رسالة ${n}`,
    rejectFor: (n: string) => `رفض رسالة ${n}`,
  },
  en: {
    title: "Waiting for you",
    failed: "What is waiting for you could not be read",
    failedText: "Messages may be waiting that do not show right now.",
    retry: "Try again",
    moderateFailed: "The review could not be saved",
    messagesH: "Sponsor messages to children",
    messagesP:
      "Approve what is fit for the child to read. The sponsor's name is never shown to the child.",
    to: "To",
    approve: "Approve",
    reject: "Reject",
    approveFor: (n: string) => `Approve the message to ${n}`,
    rejectFor: (n: string) => `Reject the message to ${n}`,
  },
});

/** قراءة الصندوق نفسها لمن يعرضه ولمن يعدّه في رأس اللوحة: مفتاحٌ واحد وطلبٌ واحد. */
export function useOrgInbox(enabled = true) {
  const fetchInbox = useDataFn("org.inbox", getOrgInbox);
  const key = useDataKey(["org-inbox"]);
  const q = useQuery({ queryKey: key, queryFn: () => fetchInbox(), enabled });
  return { ...q, key };
}

/**
 * «ما ينتظرك»: أول ما تراه الجهة الميدانية.
 *
 * رسائل الكفلاء لا تصل الطفل قبل مراجعتها هنا. القراءة والمراجعة عبر منفذ
 * البيانات، فيرسمها العرض التفاعلي برسائل نموذجية.
 */
export function OrgInbox() {
  const c = useCopy(INBOX_COPY);
  const locale = useLocale();
  const moderate = useDataFn("org.moderate", moderateMessage);
  const qc = useQueryClient();
  const { data, isPending, isError, refetch, key } = useOrgInbox();
  const [busy, setBusy] = useState<string | null>(null);

  // أثناء التحميل هيكلٌ بارتفاع الصندوق لا «لا شيء» (RT-07): كان الصندوق يُدرج
  // فوق قائمة الأطفال بعد ثوانٍ فيدفعها خارج الشاشة (CLS 0.64).
  if (isPending)
    return (
      <div
        className="mb-10 rounded-2xl border border-border bg-card p-5"
        aria-hidden="true"
        data-testid="org-inbox-skeleton"
      >
        <Skeleton className="h-6 w-32" />
        <Skeleton className="mt-4 h-14 w-full" />
      </div>
    );
  if (isError || data?.ok === false)
    return (
      <div className="mb-10">
        <Failed
          title={c.failed}
          text={c.failedText}
          retry={c.retry}
          onRetry={() => void refetch()}
        />
      </div>
    );
  const messages = data?.messages ?? [];
  if (messages.length === 0) return null;

  async function decide(id: string, approve: boolean) {
    setBusy(id);
    const res = await moderate({ data: { sponsorshipId: id, approve } });
    setBusy(null);
    if (!res.ok) toast.error(c.moderateFailed);
    await qc.invalidateQueries({ queryKey: key });
  }

  return (
    <section
      aria-labelledby="org-inbox-h"
      className="mb-10 rounded-2xl border border-bridge/50 bg-card p-5 shadow-soft"
    >
      <h2 id="org-inbox-h" className="flex items-center gap-2 text-lg font-bold">
        <Inbox className="size-5 text-bridge-ink" aria-hidden="true" />
        {c.title}
        <span className="text-sm font-normal text-muted-foreground">({messages.length})</span>
      </h2>

      {messages.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold">{c.messagesH}</h3>
          <p className="text-xs text-muted-foreground">{c.messagesP}</p>
          <ul className="mt-3 divide-y divide-border">
            {messages.map((m) => (
              <li
                key={m.sponsorship_id}
                className="flex flex-wrap items-start justify-between gap-3 py-3"
              >
                <div className="min-w-[min(100%,16rem)] flex-1">
                  <p className="text-xs text-muted-foreground">
                    {c.to} <Name>{m.orphan}</Name> · {formatDate(m.created_at, locale)}
                  </p>
                  <p dir="auto" className="mt-1 whitespace-pre-line text-sm">
                    {m.message}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    className="min-h-11"
                    aria-label={c.approveFor(isolate(m.orphan))}
                    disabled={busy === m.sponsorship_id}
                    onClick={() => decide(m.sponsorship_id, true)}
                  >
                    <Check className="size-4" aria-hidden="true" /> {c.approve}
                  </Button>
                  <Button
                    className="min-h-11"
                    variant="outline"
                    aria-label={c.rejectFor(isolate(m.orphan))}
                    disabled={busy === m.sponsorship_id}
                    onClick={() => decide(m.sponsorship_id, false)}
                  >
                    <X className="size-4" aria-hidden="true" /> {c.reject}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
