import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";

import { PanelState } from "@/components/admin/PanelState";
import type { OwnerWeeklySummary as Summary } from "@/lib/admin-deliveries";
import { getOwnerWeeklySummary } from "@/lib/admin-deliveries.functions";
import { formatDate } from "@/lib/format";
import { defineCopy, useCopy } from "@/lib/locale";

/**
 * الملخّص الأسبوعي للمالك (O1): كفالاتٌ جديدة، وملفّاتٌ تنتظر التحقّق، وتأكيدات وصولٍ
 * متأخّرة. أعدادٌ فقط من `admin_weekly_summary` (مشرفٌ بجلسة aal2)، بلا اسم طفل ولا صورة.
 */
const COPY = defineCopy("components/admin/OwnerWeeklySummary", {
  ar: {
    title: "ملخّص الأسبوع",
    since: (d: string) => `منذ ${d}`,
    sponsorships: "كفالاتٌ جديدة",
    verification: "ملفّاتٌ تنتظر التحقّق",
    overdue: (days: number) => `تأكيد وصولٍ متأخّر (أكثر من ${days} يوماً)`,
    pending: (n: number) => `تحويلاتٌ تنتظر التأكيد كلّها: ${n}`,
    unbatched: (n: number) => `دفعاتٌ مضت مهلتها ولم تُرسل بعد: ${n}`,
    waiting: (n: number) => `مبالغ عند الجهات الميدانية تنتظر أسرها: ${n}`,
    openTransfers: "افتح التحويلات",
    mfa: "الملخّص يحتاج جلسةً بعامل تحقّق ثانٍ. فعّله من حسابك ثم عد.",
    empty: "لا ملخّص متاح الآن.",
  },
  en: {
    title: "This week",
    since: (d: string) => `since ${d}`,
    sponsorships: "New sponsorships",
    verification: "Files awaiting verification",
    overdue: (days: number) => `Overdue delivery confirmations (over ${days} days)`,
    pending: (n: number) => `All transfers awaiting confirmation: ${n}`,
    unbatched: (n: number) => `Payments past their time and not sent yet: ${n}`,
    waiting: (n: number) =>
      `Amounts held by field organisations for families not reached yet: ${n}`,
    openTransfers: "Open transfers",
    mfa: "The summary needs a session with a second factor. Turn it on in your account, then come back.",
    empty: "No summary is available right now.",
  },
});

export default function OwnerWeeklySummary() {
  const t = useCopy(COPY);
  const fetchSummary = useServerFn(getOwnerWeeklySummary);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["admin-owner-weekly-summary"],
    queryFn: () => fetchSummary(),
  });
  const s: Summary | null = (data?.allowed && data.summary) || null;

  return (
    <section aria-labelledby="owner-weekly-title" className="mb-8">
      <h2 id="owner-weekly-title" className="text-h3 font-bold">
        {t.title}
        {s && (
          <span className="text-small text-muted-foreground ms-2 font-normal">
            {t.since(formatDate(s.since))}
          </span>
        )}
      </h2>
      {data?.mfa ? (
        <p role="status" className="text-small border-border bg-card mt-4 rounded-2xl border p-4">
          {t.mfa}
        </p>
      ) : !s ? (
        <div className="mt-4">
          <PanelState
            pending={isPending}
            failed={isError}
            onRetry={() => void refetch()}
            empty={!isPending && !isError}
            emptyTitle={t.empty}
          >
            {null}
          </PanelState>
        </div>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <Stat label={t.sponsorships} value={s.new_sponsorships} />
          <Stat label={t.verification} value={s.awaiting_verification} />
          <Stat
            label={t.overdue(s.overdue_days)}
            value={s.overdue_transfers}
            alert={s.overdue_transfers > 0 || s.unbatched_payments > 0}
            note={t.pending(s.pending_transfers)}
          >
            <p
              className={`text-caption ${s.unbatched_payments > 0 ? "text-destructive font-semibold" : "text-muted-foreground"}`}
            >
              {t.unbatched(s.unbatched_payments)}
            </p>
            {s.waiting_family > 0 && (
              <p className="text-caption text-muted-foreground">{t.waiting(s.waiting_family)}</p>
            )}
            <Link
              to="/admin"
              search={{ tab: "transfers" }}
              className="text-small text-primary mt-2 inline-flex min-h-11 items-center underline"
            >
              {t.openTransfers}
            </Link>
          </Stat>
        </dl>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  alert,
  note,
  children,
}: {
  label: string;
  value: number;
  alert?: boolean;
  note?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`bg-card rounded-2xl border p-4 ${alert ? "border-destructive" : "border-border"}`}
    >
      <dt className="text-small text-muted-foreground">{label}</dt>
      <dd className={`text-h2 mt-1 font-bold tabular-nums ${alert ? "text-destructive" : ""}`}>
        {value}
      </dd>
      {note && <dd className="text-caption text-muted-foreground">{note}</dd>}
      {children && <dd>{children}</dd>}
    </div>
  );
}
