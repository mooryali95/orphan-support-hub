import { ReturnForm, type Settled } from "@/components/admin/transfers/BatchLines";
import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { REST_COPY } from "@/components/admin/transfers/rest.copy";
import { SETTLE_COPY } from "@/components/admin/transfers/settle.copy";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import type { BatchLine, BatchScreen } from "@/lib/transfers";
import { acceptFamilyWait, proposeTransferShortfall } from "@/lib/transfers.functions";

/** باقي أسرةٍ أخذت بعض نصيبها ثم غابت: كم هو ولماذا، ثم من يقرّره اليوم. وما أخذته لا يمسّه شيءٌ هنا. */
export default function RestSteps({
  line,
  screen,
  onDone,
}: {
  line: BatchLine;
  screen: BatchScreen;
  onDone: Settled;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const t = useCopy(REST_COPY);
  const x = useCopy(SETTLE_COPY);
  const locale = useLocale();
  const wait = useSend();
  const lost = useSend();
  const r = line.row;
  if (!r?.rest) return null;
  const { can, why } = screen;
  const { step, ask_currency: cur } = r;
  // للباقي وحده زرّ: بعد أن يُؤكَّد ما أُخذ، وقبل أن يُقترح فيه شيء.
  const ask = ["absent", "left", "gap", "waits"].includes(step) ? (r.ask ?? 0) : 0;
  const left = step === "check" ? (r.more ?? 0) : ask;
  const money = (n: number) => formatMoneyExact(n, cur, locale);
  return (
    <div className="space-y-1 text-small leading-7" data-rest={r.rest}>
      <p>
        {step === "gap" ? (
          t.gap(money(ask))
        ) : (
          <>
            {left > 0 && t.left(money(left))} {r.problem && c.problem[r.problem]}
          </>
        )}
        {step === "waits" && (
          <span className="block text-muted-foreground">
            {t.waits} {r.waiting_reason && <bdi>{r.waiting_reason}</bdi>}
          </span>
        )}
        {step === "check" && <span className="block">{t.first}</span>}
      </p>
      {ask > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 empty:hidden">
          {can.confirm && !why.confirm && step === "absent" && (
            <ReasonStep
              button={t.wait}
              lead={t.waits}
              yes={t.wait}
              busy={wait.busy}
              refused={wait.refused}
              hook="rest-wait"
              onSend={async (reason) => {
                const done = await wait.send(() =>
                  acceptFamilyWait({ data: { row: r.id, reason } }),
                );
                if (done)
                  await onDone(
                    done.closed ? `${t.waited(line.child)} ${c.allClosed}` : t.waited(line.child),
                    { row: r.id },
                  );
                return done !== null;
              }}
            />
          )}
          {can.propose_return && (
            <>
              <ReturnForm
                quiet
                target={{ row: r.id }}
                currency={cur}
                amount={ask}
                button={t.back}
                lead={t.backLead}
                onDone={onDone}
              />
              <ReasonStep
                quiet
                button={t.lost}
                lead={t.lostLead(money(ask))}
                yes={x.shortfall.yes}
                label={x.shortfall.reason}
                busy={lost.busy}
                refused={lost.refused}
                hook="rest-lost"
                onSend={async (reason) => {
                  const done = await lost.send(() =>
                    proposeTransferShortfall({ data: { row: r.id, reason, seen: ask } }),
                  );
                  if (done) await onDone(x.shortfall.saved);
                  return done !== null;
                }}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
