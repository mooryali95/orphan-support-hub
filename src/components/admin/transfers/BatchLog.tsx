import { useQuery } from "@tanstack/react-query";

import { BATCH_LOG_COPY } from "@/components/admin/transfers/BatchLog.copy";
import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { Cash, RefusalNote, Signature } from "@/components/admin/transfers/parts";
import { refusedBy } from "@/components/admin/transfers/use-transfer";
import { Button } from "@/components/ui/button";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { formatDate } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { LOG_ACTIONS, type LogAction, type LogRow } from "@/lib/transfers";
import { getTransferLog } from "@/lib/transfers.functions";

const known = (a: string): a is LogAction => (LOG_ACTIONS as readonly string[]).includes(a);

function Row({ r }: { r: LogRow }) {
  const c = useCopy(BATCH_LOG_COPY);
  const t = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  return (
    <li className="py-3" data-log={r.action}>
      <p className="font-semibold">
        {known(r.action) ? c.action[r.action] : c.other}
        {r.line_no !== null && (
          <span className="font-normal text-muted-foreground"> · {c.line(r.line_no)}</span>
        )}
        {r.amount !== null && r.currency && (
          <>
            {" · "}
            <Cash amount={r.amount} currency={r.currency} />
          </>
        )}
      </p>
      <p className="text-caption leading-6 text-muted-foreground">
        {r.who && (
          <>
            <Signature value={r.who} />
            {r.for && (
              <>
                {" "}
                {c.insteadOf} <Signature value={r.for} />
              </>
            )}
            {" · "}
          </>
        )}
        {formatDate(r.at, locale)}{" "}
        <bdi dir="ltr">
          {new Date(r.at).toLocaleTimeString(locale, {
            numberingSystem: "latn",
            timeStyle: "short",
            timeZone: "Asia/Riyadh",
          })}
        </bdi>
        {r.bank_ref && (
          <>
            {" · "}
            {t.print.ref} <bdi dir="ltr">{r.bank_ref}</bdi>
          </>
        )}
      </p>
      {(r.reason || r.problem) && (
        <p className="leading-7">
          <bdi>{r.problem ? t.problem[r.problem] : r.reason}</bdi>
        </p>
      )}
    </li>
  );
}

/** سجلّ تحويلٍ واحد للمشرف: يُقرأ حين يُفتح، ومن خادمٍ يفحص الصلاحية والتحقّق بخطوتين. */
export default function BatchLog({ id }: { id: string }) {
  const c = useCopy(BATCH_LOG_COPY);
  const q = useQuery({
    queryKey: ["transfer-batch", id, "log"],
    queryFn: () => getTransferLog({ data: { id } }),
    staleTime: 0,
  });
  if (q.isPending) return <PanelSkeleton />;
  if (!q.data?.ok)
    return (
      <div className="space-y-3 text-small">
        {q.data ? (
          <RefusalNote refused={refusedBy(q.data)} />
        ) : (
          <p role="alert" className="leading-7">
            {c.failed}
          </p>
        )}
        <Button type="button" variant="outline" onClick={() => void q.refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  const rows = q.data.data;
  return (
    <div className="text-small" data-transfer-log>
      <p className="text-muted-foreground">{rows.length > 0 ? c.lead : c.empty}</p>
      <ol className="mt-2 divide-y divide-border">
        {rows.map((r) => (
          <Row key={r.id} r={r} />
        ))}
      </ol>
    </div>
  );
}
