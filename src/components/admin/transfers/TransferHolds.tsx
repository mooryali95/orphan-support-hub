import { useQuery, useQueryClient } from "@tanstack/react-query";

import { refusalText, TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { HoldForm } from "@/components/admin/transfers/HoldForm";
import { MovedMonths } from "@/components/admin/transfers/MovedMonths";
import { RefusalNote, Said } from "@/components/admin/transfers/parts";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { refusedBy, useSaid, useSend } from "@/components/admin/transfers/use-transfer";
import { TRANSFER_WAYS_COPY } from "@/components/admin/transfers/ways.copy";
import { Button } from "@/components/ui/button";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import type { TransferOrg } from "@/lib/transfers";
import {
  askRefundAgain,
  getTransferHolds,
  liftTransferHold,
  type HoldItem,
} from "@/lib/transfers.functions";

/** المحجوز في دولة: ما هو، وسببه، ومن يرفعه. الطفل والدفعة يُحجزان من سطرهما، والجهة من هنا. */
function Hold({
  h,
  code,
  onDone,
}: {
  h: HoldItem;
  code: string | undefined;
  onDone: (text: string) => void;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const codes = useCopy(TRANSFER_CODES_COPY);
  const ways = useCopy(TRANSFER_WAYS_COPY);
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  const who = h.child ?? h.org;
  const way = h.way && refusalText(codes, h.way);
  return (
    <li className="space-y-2 rounded-2xl border border-border p-4 leading-7" data-hold={h.scope}>
      <p>
        <b>{who ? <bdi>{who}</bdi> : c.holdScope[h.scope]}</b>
        {code && (
          <span className="text-muted-foreground" data-hold-code>
            {" · "}
            <bdi dir="ltr">{code}</bdi>
          </span>
        )}
        {who && <span className="text-muted-foreground"> · {c.holdScope[h.scope]}</span>}
        {h.payment && (
          <span className="text-muted-foreground">
            {" · "}
            <bdi dir="ltr">{h.payment}</bdi>
          </span>
        )}
      </p>
      <p>
        {codes.hold[h.reason] ?? codes.hold.review}
        {h.amount && h.currency && (
          <>
            {" · "}
            <b data-hold-amount>{formatMoneyPaid(h.amount, h.currency, locale)}</b>
          </>
        )}
        {" · "}
        {c.holdSince(formatDate(h.since, locale))}
        {/* وعدُ الرد يكتبه النظام، وسطرُه يعيد ما قبله */}
        {h.note && h.reason !== "refund_due" && (
          <span className="block text-muted-foreground">
            <bdi>{h.note}</bdi>
          </span>
        )}
      </p>
      {h.lift ? (
        <ReasonStep
          button={c.lift}
          yes={c.lift}
          busy={busy}
          refused={refused}
          hook="lift"
          onSend={async (reason) => {
            const done = await send(() => liftTransferHold({ data: { id: h.id, reason } }));
            if (done) onDone(c.lifted);
            return done !== null;
          }}
        />
      ) : h.way === "ask" ? (
        <ReasonStep
          button={ways.askAgain}
          lead={ways.askAgainLead}
          yes={ways.askAgain}
          busy={busy}
          refused={refused}
          hook="ask-again"
          onSend={async (reason) => {
            const done = await send(() => askRefundAgain({ data: { id: h.id, reason } }));
            if (done) onDone(ways.askedAgain);
            return done !== null;
          }}
        />
      ) : (
        <p className="text-muted-foreground" data-hold-way={h.way ?? "officer"}>
          {way ? `${way.what} ${way.next}` : c.liftOfficer}
        </p>
      )}
    </li>
  );
}

export function TransferHolds({ country, orgs }: { country: string; orgs: TransferOrg[] }) {
  const c = useCopy(TRANSFERS_COPY);
  const client = useQueryClient();
  const { note, box, say } = useSaid();
  const q = useQuery({
    queryKey: ["transfers", "holds", country],
    queryFn: () => getTransferHolds({ data: { country } }),
  });
  const res = q.data;
  const done = (text: string) => {
    void client.invalidateQueries({ queryKey: ["transfers"] });
    say(text);
  };
  if (q.isPending) return <PanelSkeleton />;
  if (!res?.ok)
    return (
      <div className="space-y-3">
        <RefusalNote refused={res ? refusedBy(res) : { code: "failed", more: {} }} />
        <Button variant="outline" onClick={() => void q.refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  const moved = res.data.moved ?? [];
  return (
    <div className="space-y-4 text-small" data-transfer-holds>
      <Said box={box}>{note}</Said>
      {moved.length > 0 && (
        <section className="space-y-3">
          <h4 className="text-title font-bold">{c.movedTitle}</h4>
          <p className="max-w-3xl leading-7">{c.movedLead}</p>
          <ul className="space-y-3">
            {moved.map((m) => (
              <MovedMonths
                key={`${m.child_id}:${m.decision ?? "open"}:${m.months.map((x) => x.id).join()}`}
                m={m}
                onDone={done}
              />
            ))}
          </ul>
        </section>
      )}
      <p className="max-w-3xl leading-7">{c.holdsLead}</p>
      {res.data.items.length === 0 && <p className="font-semibold">{c.holdsNone}</p>}
      <ul className="space-y-3">
        {res.data.items.map((h) => (
          <Hold key={h.id} h={h} code={res.data.codes[h.id]} onDone={done} />
        ))}
      </ul>
      {orgs.length > 0 && (
        <HoldForm
          button={c.holdOrg}
          officer={res.data.officer}
          targets={orgs.map((o) => ({ scope: "org", id: o.org_id, text: o.org }))}
          onDone={(n) => done(n > 0 ? c.heldSent(n) : c.held)}
        />
      )}
    </div>
  );
}
