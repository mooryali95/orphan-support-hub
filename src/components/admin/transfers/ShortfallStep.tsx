import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { SETTLE_COPY } from "@/components/admin/transfers/settle.copy";
import { useSend } from "@/components/admin/transfers/use-transfer";
import type { Settled } from "@/components/admin/transfers/BatchLines";
import { formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import type { BatchLine, BatchScreen } from "@/lib/transfers";
import { proposeTransferShortfall } from "@/lib/transfers.functions";

/**
 * «عاد ٤٥ من ٥٠، وينقصه ٥»، ومعه زرّ تسجيل النقص. المبلغ من الخادم: ما ينقص هذا الصفّ وحده، وهو ما يُرسَل معه ويقبله.
 * وقبل أن يُقبل ما وصل لا يُقال كم ينقصه: الرقم المحسوب من المُرسل يصير غيرَه بعد القبول.
 */
export function ShortfallStep({
  line,
  screen,
  quiet = false,
  onDone,
}: {
  line: BatchLine;
  screen: BatchScreen;
  quiet?: boolean;
  onDone: Settled;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const x = useCopy(SETTLE_COPY);
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  const r = line.row;
  if (!r) return null;
  const money = (n: number) => formatMoneyExact(n, r.ask_currency, locale);
  const ask = r.ask ?? 0;
  const came = r.status === "returned" ? money(r.came ?? 0) : null;
  const none = r.step === "empty";
  if (came && r.step === "accept")
    return <p className="text-small leading-7">{c.cameUnknown(came)}</p>;
  if (!none && !(came && r.step === "gap")) return null;
  return (
    <>
      <p className="text-small leading-7">
        {came ? c.cameShort(came, money(r.due ?? line.sent), money(ask)) : x.none}
      </p>
      {screen.can.propose_return && (
        <ReasonStep
          quiet={quiet}
          button={none ? x.noneButton : x.shortfall.button}
          lead={none ? x.noneLead : x.shortfall.lead(money(ask))}
          yes={x.shortfall.yes}
          label={none ? x.noneWhy : x.shortfall.reason}
          busy={busy}
          refused={refused}
          hook="shortfall"
          onSend={async (reason) => {
            const done = await send(() =>
              proposeTransferShortfall({ data: { row: r.id, reason, seen: ask } }),
            );
            if (done) await onDone(x.shortfall.saved);
            return done !== null;
          }}
        />
      )}
    </>
  );
}
