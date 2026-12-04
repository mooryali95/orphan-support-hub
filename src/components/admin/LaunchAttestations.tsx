import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { PanelState } from "@/components/admin/PanelState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ATTEST_ITEMS,
  RUNBOOK_STEP,
  type AttestItem,
  type Attestation,
} from "@/lib/launch-readiness";
import { getLaunchAttestations, setLaunchAttestation } from "@/lib/launch-readiness.functions";
import { defineCopy, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/LaunchAttestations", {
  ar: {
    title: "إقرارات الإطلاق",
    lead: "بنودٌ لا تفحصها المنصّة بنفسها. أقرّ بكلّ بندٍ بعد أن تتحقّق منه كما في دليل الإطلاق، واكتب كيف تحقّقت. الإقرار يُسجَّل باسمك وتاريخه في تدقيقٍ لا يُعدَّل، ويُسحب بسبب.",
    attested: "مُقَرّ",
    revoked: "مسحوب",
    none: "لم يُقَرّ بعد",
    by: (who: string, at: string) => `أقرّ به ${who} في ${at}`,
    step: (n: number) => `الخطوة ${n}`,
    note: "كيف تحقّقت (خمسة أحرف على الأقل)",
    drill: "تاريخ آخر تمرين استعادة",
    attest: "أقرّ",
    revoke: "اسحب الإقرار",
    saved: "سُجّل في التدقيق.",
    failed: "تعذّر الحفظ. راجع السبب والتاريخ.",
    denied: "للإدارة وحدها.",
    otp_template: "قالب رمز الدخول في Supabase يعرض الرمز",
    smtp: "بريد SMTP للإنتاج يوصل الرمز",
    child_protection: "مسؤول حماية الطفل وبديله وقناة البلاغ",
    retention_policy: "مدد الاستبقاء معتمدة ومفعّلة",
    legal_approval: "الشروط والخصوصية وسياسة الاسترداد ونصّ الإيصال معتمدة",
    wamy_vector_logo: "شعار الندوة المتّجه، أو قرار إبقاء الحالي",
    official_sources: "المصادر الرسمية لسريلانكا وباكستان",
    scheduler: "المجدول يستدعي المسارات الأربعة بمواعيدها",
    backup_pitr: "النسخ اليومي وPITR مفعّلان وتمرين الاستعادة ناجح",
    photo_consent: "موافقة أولياء الأمور على الصور في دول التركيز",
  },
  en: {
    title: "Launch attestations",
    lead: "Items the platform cannot check itself. Attest each one after checking it as the launch runbook says, and write how you checked. The attestation is written with your name and date to an append only audit, and is revoked with a reason.",
    attested: "Attested",
    revoked: "Revoked",
    none: "Not attested yet",
    by: (who: string, at: string) => `Attested by ${who} on ${at}`,
    step: (n: number) => `Step ${n}`,
    note: "How you checked (at least five characters)",
    drill: "Date of the last restore drill",
    attest: "Attest",
    revoke: "Revoke attestation",
    saved: "Written to the audit.",
    failed: "Could not save. Check the reason and the date.",
    denied: "Administrators only.",
    otp_template: "Supabase sign in template shows the code",
    smtp: "Production SMTP delivers the code",
    child_protection: "Child protection officer, deputy and reporting channel",
    retention_policy: "Retention periods approved and enabled",
    legal_approval: "Terms, privacy, refund policy and receipt text approved",
    wamy_vector_logo: "WAMY vector logo, or a decision to keep the current one",
    official_sources: "Official sources for Sri Lanka and Pakistan",
    scheduler: "The scheduler calls the four routes on time",
    backup_pitr: "Daily backups and PITR on, and a successful restore drill",
    photo_consent: "Guardian consent for photos in the core countries",
  },
});

/** إقرارات يدوية بسببٍ مكتوب؛ صفوفها في «ما بقي قبل الإطلاق». */
export default function LaunchAttestations() {
  const t = useCopy(COPY);
  const fetchRows = useServerFn(getLaunchAttestations);
  const save = useServerFn(setLaunchAttestation);
  const qc = useQueryClient();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["launch-attestations"],
    queryFn: () => fetchRows(),
  });
  const rows: Attestation[] = data && data.ok ? data.data : [];

  return (
    <section
      aria-labelledby="launch-attestations"
      className="rounded-3xl border border-border bg-card p-6 shadow-soft"
      data-launch-attestations
    >
      <h2 id="launch-attestations" className="font-display text-xl font-bold">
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
          {ATTEST_ITEMS.map((item) => (
            <AttestRow
              key={item}
              item={item}
              last={rows.find((r) => r.item === item) ?? null}
              onSave={async (state, note, drillOn) => {
                const r = await save({ data: { item, state, note, drillOn } });
                if (r.ok) {
                  toast.success(t.saved);
                  await qc.invalidateQueries({ queryKey: ["launch-attestations"] });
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

function AttestRow({
  item,
  last,
  onSave,
}: {
  item: AttestItem;
  last: Attestation | null;
  onSave: (state: "attested" | "revoked", note: string, drillOn: string | null) => Promise<void>;
}) {
  const t = useCopy(COPY);
  const [note, setNote] = useState("");
  const [drill, setDrill] = useState(last?.drill_on ?? "");
  const [busy, setBusy] = useState(false);
  const needsDrill = item === "backup_pitr";
  const ok = note.trim().length >= 5 && !busy;
  const run = async (state: "attested" | "revoked") => {
    setBusy(true);
    try {
      await onSave(state, note.trim(), needsDrill && drill ? drill : null);
      setNote("");
    } finally {
      setBusy(false);
    }
  };
  const status = last ? (last.state === "attested" ? t.attested : t.revoked) : t.none;
  return (
    <li data-attest-item={item} data-state={last?.state ?? "none"}>
      <p className="font-bold">
        {t[item]}
        <span className="ms-2 text-xs font-normal text-muted-foreground">
          {status}، {t.step(RUNBOOK_STEP[item])}
        </span>
      </p>
      {last?.state === "attested" && last.by && last.at && (
        <p className="text-sm text-muted-foreground">
          {t.by(last.by, last.at.slice(0, 10))}
          {last.drill_on && (
            <>
              {"، "}
              {t.drill} <bdi dir="ltr">{last.drill_on}</bdi>
            </>
          )}
        </p>
      )}
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label={t.note}
          placeholder={t.note}
          rows={1}
        />
        {needsDrill && (
          <Input
            type="date"
            dir="ltr"
            value={drill}
            onChange={(e) => setDrill(e.target.value)}
            aria-label={t.drill}
          />
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={!ok || (needsDrill && !drill)}
          onClick={() => void run("attested")}
        >
          {t.attest}
        </Button>
        {last?.state === "attested" && (
          <Button size="sm" variant="outline" disabled={!ok} onClick={() => void run("revoked")}>
            {t.revoke}
          </Button>
        )}
      </div>
    </li>
  );
}
