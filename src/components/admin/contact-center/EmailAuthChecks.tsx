import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { EmailAuthRow } from "@/lib/contact-center/admin";
import { getEmailAuthChecks, setEmailAuthCheck } from "@/lib/contact-center/admin.functions";
import { EMAIL_AUTH_RECORDS, type EmailAuthRecord } from "@/lib/launch-readiness";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/EmailAuthChecks", {
  ar: {
    title: "توثيق نطاق البريد",
    lead: "المنصّة لا تفحص DNS بنفسها. افحص كل سجل بأداة DNS ثم أكّده هنا بالنطاق وملاحظة. التأكيد شهادتك، ويُسجَّل في تدقيق لا يُعدَّل، ويُسحب بسبب إن تغيّر السجل.",
    confirmed: "مؤكَّد",
    revoked: "مسحوب",
    none: "لم يؤكَّد بعد",
    domain: "النطاق، مثل mail.example.org",
    note: "ملاحظة: كيف فحصت (خمسة أحرف على الأقل)",
    confirm: "أكّد",
    revoke: "اسحب التأكيد",
    saved: "سُجّل في التدقيق.",
    failed: "تعذّر الحفظ. راجع النطاق والملاحظة.",
    denied: "للإدارة وحدها.",
  },
  en: {
    title: "Mail domain authentication",
    lead: "The platform does not check DNS itself. Check each record with a DNS tool, then confirm it here with the domain and a note. The confirmation is your statement, is written to an append only audit, and is revoked with a reason if the record changes.",
    confirmed: "Confirmed",
    revoked: "Revoked",
    none: "Not confirmed yet",
    domain: "Domain, such as mail.example.org",
    note: "Note: how you checked (at least five characters)",
    confirm: "Confirm",
    revoke: "Revoke confirmation",
    saved: "Written to the audit.",
    failed: "Could not save. Check the domain and the note.",
    denied: "Administrators only.",
  },
});

/** تأكيدات SPF وDKIM وDMARC اليدوية؛ صفوفها في «ما بقي قبل الإطلاق» (الخطوة ١٤). */
export default function EmailAuthChecks() {
  const t = useCopy(COPY);
  const fetchRows = useServerFn(getEmailAuthChecks);
  const save = useServerFn(setEmailAuthCheck);
  const qc = useQueryClient();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["cc-email-auth"],
    queryFn: () => fetchRows(),
  });
  const rows: EmailAuthRow[] = data && data.ok ? data.data : [];

  return (
    <section
      aria-labelledby="email-auth"
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      data-email-auth
    >
      <h2 id="email-auth" className="font-display text-xl font-bold">
        {t.title}
      </h2>
      <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">{t.lead}</p>
      <PanelState
        pending={isPending}
        failed={isError}
        onRetry={() => void refetch()}
        empty={false}
        emptyTitle=""
        emptyNext=""
      >
        {null}
      </PanelState>
      {data && !data.ok && <p className="mt-4 text-sm">{t.denied}</p>}
      {data?.ok && (
        <ul className="mt-5 space-y-5">
          {EMAIL_AUTH_RECORDS.map((rec) => (
            <RecordRow
              key={rec}
              record={rec}
              last={rows.find((r) => r.record === rec) ?? null}
              onSave={async (state, domain, note) => {
                const r = await save({ data: { record: rec, state, domain, note } });
                if (r.ok) {
                  toast.success(t.saved);
                  await qc.invalidateQueries({ queryKey: ["cc-email-auth"] });
                  await qc.invalidateQueries({ queryKey: ["launch-readiness"] });
                } else toast.error(t.failed);
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function RecordRow({
  record,
  last,
  onSave,
}: {
  record: EmailAuthRecord;
  last: EmailAuthRow | null;
  onSave: (state: "confirmed" | "revoked", domain: string, note: string) => Promise<void>;
}) {
  const t = useCopy(COPY);
  const [domain, setDomain] = useState(last?.domain ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = domain.trim().length >= 3 && note.trim().length >= 5 && !busy;
  const run = async (state: "confirmed" | "revoked") => {
    setBusy(true);
    try {
      await onSave(state, domain.trim().toLowerCase(), note.trim());
      setNote("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <li data-email-auth-record={record} data-state={last?.state ?? "none"}>
      <p className="font-bold">
        <bdi dir="ltr">{record.toUpperCase()}</bdi>
        <span className="ms-2 text-xs font-normal text-muted-foreground">
          {last ? (last.state === "confirmed" ? t.confirmed : t.revoked) : t.none}
          {last && (
            <>
              {"، "}
              <bdi dir="ltr">{last.domain}</bdi>
            </>
          )}
        </span>
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Input
          dir="ltr"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          aria-label={t.domain}
          placeholder={t.domain}
        />
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label={t.note}
          placeholder={t.note}
          rows={1}
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" disabled={!ok} onClick={() => void run("confirmed")}>
          {t.confirm}
        </Button>
        {last?.state === "confirmed" && (
          <Button size="sm" variant="outline" disabled={!ok} onClick={() => void run("revoked")}>
            {t.revoke}
          </Button>
        )}
      </div>
    </li>
  );
}
