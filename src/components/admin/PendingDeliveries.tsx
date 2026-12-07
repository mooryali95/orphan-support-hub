import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ExternalLink, Loader2, PackageCheck } from "lucide-react";
import { useState } from "react";

import { PanelState } from "@/components/admin/PanelState";
import { Name } from "@/components/kit/Name";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DELIVERY_OVERDUE_DAYS,
  overdueCount,
  type DeliveryError,
  type PendingDeliveryRow,
} from "@/lib/admin-deliveries";
import { adminConfirmDelivery, listPendingDeliveries } from "@/lib/admin-deliveries.functions";
import { formatDate, formatMoney } from "@/lib/format";
import { defineCopy, useCopy } from "@/lib/locale";

/**
 * وصولٌ بانتظار تأكيد الإدارة. بعد 0010 لا تؤكّد الجهة بنفسها: ترفع المستند
 * في مجلّد الطفل، والمشرف (aal2) يراجعه هنا ويؤكّد. لا صورة طفل؛ الرابط موقَّع
 * بعميل المشرف عبر سياسة الخزنة نفسها، ولمدّة قصيرة.
 */
const COPY = defineCopy("components/admin/PendingDeliveries", {
  ar: {
    title: (n: number) => `وصولٌ بانتظار تأكيد الإدارة (${n})`,
    empty: "لا تحويلات تنتظر تأكيد الوصول.",
    next: "حين ترفع الجهة الميدانية مستند وصول الدعم يظهر هنا لتراجعه وتؤكّده.",
    mfa: "تأكيد الوصول يحتاج جلسةً بعامل تحقّق ثانٍ. فعّله من حسابك ثم عد.",
    period: (d: string) => `عن ${d}`,
    sent: (d: string) => `حُوّل ${d}`,
    uploaded: (d: string) => `رُفع ${d}`,
    proof: "مستند الوصول",
    noProof: "لم ترفع الجهة مستند الوصول بعد.",
    noLink: "تعذّر توقيع الرابط",
    note: "ملاحظة (اختياري)",
    confirm: "تأكيد الوصول",
    confirmFor: (name: string) => `تأكيد وصول دعم ${name}`,
    confirmed: "سُجّل وصول الدعم وأُبلغ الكافل.",
    overdueCount: (n: number, days: number) =>
      `${n} متأخّر عن مهلة ${days} يوماً، ويُنبَّه المشرفون عليه مرّة واحدة.`,
    overdue: (d: number) => `متأخّر: ${d} يوماً منذ التحويل`,
    errors: {
      mfa_required: "تحتاج جلسةً بعامل تحقّق ثانٍ لتأكيد الوصول.",
      delivery_denied: "تأكيد الوصول للإدارة وحدها.",
      proof_required: "اختر مستند الوصول أولاً.",
      proof_missing: "المستند غير موجود في الخزنة. اطلب من الجهة رفعه من جديد.",
      proof_outside_orphan: "المستند ليس في مجلّد هذا الطفل، فلا يُقبل.",
      failed: "تعذّر التأكيد، حاول مرّة أخرى.",
    } satisfies Record<DeliveryError, string>,
  },
  en: {
    title: (n: number) => `Deliveries awaiting admin confirmation (${n})`,
    empty: "No transfers are waiting for delivery confirmation.",
    next: "When a field organisation uploads delivery proof, it appears here for you to review and confirm.",
    mfa: "Confirming delivery needs a session with a second factor. Turn it on in your account, then come back.",
    period: (d: string) => `for ${d}`,
    sent: (d: string) => `transferred ${d}`,
    uploaded: (d: string) => `uploaded ${d}`,
    proof: "Delivery proof",
    noProof: "The organisation has not uploaded delivery proof yet.",
    noLink: "Link could not be signed",
    note: "Note (optional)",
    confirm: "Confirm delivery",
    confirmFor: (name: string) => `Confirm delivery for ${name}`,
    confirmed: "Delivery recorded and the sponsor notified.",
    overdueCount: (n: number, days: number) =>
      `${n} past the ${days}-day limit; admins are alerted once for each.`,
    overdue: (d: number) => `Overdue: ${d} days since transfer`,
    errors: {
      mfa_required: "You need a session with a second factor to confirm delivery.",
      delivery_denied: "Only admins can confirm delivery.",
      proof_required: "Choose the delivery proof first.",
      proof_missing: "The document is not in storage. Ask the organisation to upload it again.",
      proof_outside_orphan: "The document is not in this child's folder, so it cannot be used.",
      failed: "Could not confirm. Try again.",
    } satisfies Record<DeliveryError, string>,
  },
});

const KEY = ["admin-pending-deliveries"] as const;

export default function PendingDeliveries() {
  const t = useCopy(COPY);
  const fetchRows = useServerFn(listPendingDeliveries);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: KEY,
    queryFn: () => fetchRows(),
  });
  const rows = (data?.allowed && data.rows) || [];
  const late = overdueCount(rows);

  return (
    <section aria-labelledby="pending-deliveries-title">
      <h2 id="pending-deliveries-title" className="text-h3 font-bold">
        {t.title(rows.length)}
      </h2>
      {late > 0 && (
        <p
          role="status"
          data-overdue-count={late}
          className="text-small text-destructive mt-2 flex items-center gap-2 font-semibold"
        >
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          {t.overdueCount(late, DELIVERY_OVERDUE_DAYS)}
        </p>
      )}
      <div className="mt-4 space-y-3">
        {data?.mfa ? (
          <p role="status" className="text-small border-border bg-card rounded-2xl border p-4">
            {t.mfa}
          </p>
        ) : (
          <PanelState
            pending={isPending}
            failed={isError}
            onRetry={() => void refetch()}
            empty={rows.length === 0}
            emptyTitle={t.empty}
            emptyNext={t.next}
          >
            {null}
          </PanelState>
        )}
        {rows.map((r) => (
          <DeliveryCard key={r.id} row={r} />
        ))}
      </div>
    </section>
  );
}

function DeliveryCard({ row }: { row: PendingDeliveryRow }) {
  const t = useCopy(COPY);
  const confirm = useServerFn(adminConfirmDelivery);
  const qc = useQueryClient();
  const [proof, setProof] = useState(row.proofs[0]?.path ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DeliveryError | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    if (!proof) {
      setError("proof_required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await confirm({
        data: { disbursementId: row.id, proofPath: proof, note: note || undefined },
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDone(true);
      await qc.invalidateQueries({ queryKey: KEY });
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  const facts = [
    row.country,
    row.org,
    formatMoney(row.amount, row.currency),
    row.period_start ? t.period(formatDate(row.period_start)) : "",
    t.sent(formatDate(row.created_at)),
  ].filter(Boolean);

  return (
    <article
      data-overdue={row.overdue ? "true" : undefined}
      className={`bg-card rounded-2xl border p-4 ${row.overdue ? "border-destructive" : "border-border"}`}
    >
      <p className="text-title font-bold">
        <Name>{row.orphan}</Name>
      </p>
      {row.overdue && (
        <p className="text-caption text-destructive mt-1 inline-flex items-center gap-1 font-semibold">
          <AlertTriangle className="size-4" aria-hidden="true" />
          {t.overdue(row.days_waiting)}
        </p>
      )}
      <p className="text-caption text-muted-foreground mt-1">{facts.join(" · ")}</p>

      <fieldset className="mt-3">
        <legend className="text-small font-semibold">{t.proof}</legend>
        {row.proofs.length === 0 ? (
          <p className="text-small text-muted-foreground mt-1">{t.noProof}</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {row.proofs.map((p) => (
              <li key={p.path} className="text-small flex flex-wrap items-center gap-2">
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    name={`proof-${row.id}`}
                    value={p.path}
                    checked={proof === p.path}
                    onChange={() => setProof(p.path)}
                  />
                  <span>{t.uploaded(formatDate(p.uploaded_at))}</span>
                </label>
                {p.url ? (
                  <a
                    href={p.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary inline-flex min-h-11 items-center gap-1 underline"
                  >
                    {p.path.split("/").pop()}
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="text-muted-foreground">{t.noLink}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      {!done && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Input
            aria-label={t.note}
            placeholder={t.note}
            className="min-h-11 w-full sm:w-64"
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button
            className="min-h-11"
            aria-label={t.confirmFor(row.orphan)}
            disabled={busy || row.proofs.length === 0}
            onClick={() => void submit()}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <PackageCheck className="size-4" aria-hidden="true" />
            )}
            {t.confirm}
          </Button>
        </div>
      )}
      <div aria-live="polite" className="text-small mt-2">
        {error && <p className="text-destructive">{t.errors[error]}</p>}
        {done && <p>{t.confirmed}</p>}
      </div>
    </article>
  );
}
