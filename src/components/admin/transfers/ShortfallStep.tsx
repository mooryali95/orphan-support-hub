import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { useSend } from "@/components/admin/transfers/use-transfer";
import type { Settled } from "@/components/admin/transfers/BatchLines";
import { formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { gapOf, shareUnknown, type BatchLine, type BatchScreen } from "@/lib/transfers";
import { proposeTransferShortfall } from "@/lib/transfers.functions";

/**
 * «عاد ٤٥ من ٥٠، وينقصه ٥»، ومعه زرّ تسجيل النقص. المبلغ يحسبه الخادم: ما ينقص النصيب، ولا يزيد على ما ينقص
 * حساب التحويل نفسه، فما نقص قبل أن يصل الجهة يُحسم بقبول المبلغ الواصل لا هنا.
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
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  const r = line.row;
  const missing = r?.missing ?? 0;
  if (!r || missing <= 0) return null;
  const b = screen.batch;
  const cur = r.due !== null && b.received_currency ? b.received_currency : b.currency;
  const whole = r.due ?? line.sent;
  const money = (n: number) => formatMoneyExact(n, cur, locale);
  const gap = gapOf(screen);
  return (
    <>
      <p className="text-small leading-7">
        {c.cameShort(money((whole * 100 - missing * 100) / 100), money(whole), money(missing))}
      </p>
      {gap && screen.can.propose_return && !r.return_pending && !shareUnknown(r, screen) && (
        <ReasonStep
          quiet={quiet}
          button={c.shortfall.button}
          lead={[
            c.shortfall.lead(money(Math.min(missing, gap.amount))),
            missing > gap.amount &&
              c.shortfall.part(money((missing * 100 - gap.amount * 100) / 100)),
          ]
            .filter(Boolean)
            .join(" ")}
          yes={c.shortfall.yes}
          label={c.shortfall.reason}
          busy={busy}
          refused={refused}
          hook="shortfall"
          onSend={async (reason) => {
            const done = await send(() =>
              proposeTransferShortfall({ data: { row: r.id, reason } }),
            );
            if (done) await onDone(c.shortfall.saved);
            return done !== null;
          }}
        />
      )}
    </>
  );
}
