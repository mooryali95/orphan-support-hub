import type { ReactNode } from "react";

import { ReturnForm, type Settled } from "@/components/admin/transfers/BatchLines";
import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { Cash, Signature } from "@/components/admin/transfers/parts";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { SETTLE_COPY } from "@/components/admin/transfers/settle.copy";
import { ShortfallStep } from "@/components/admin/transfers/ShortfallStep";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { Name } from "@/components/kit/Name";
import { formatRate } from "@/lib/currency";
import { formatDate, formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { gapOf, rateGap, shortRows, type BatchScreen } from "@/lib/transfers";
import { acceptTransferReceived } from "@/lib/transfers.functions";

/** ما لا يُغلق التحويل من نفسه: مبلغٌ وصل ناقصاً أو على غير سعره، ونصيبُ طفلٍ عاد ناقصاً. */

/** الفرق عن سعر المنصّة بالعملتين ونسبته: يراه من يؤكّد ومن يقبل، قريباً كان أو بعيداً. */
export function RateGap({ screen }: { screen: BatchScreen }) {
  const a = useCopy(SETTLE_COPY).arrived;
  const locale = useLocale();
  const g = rateGap(screen);
  if (!g) return null;
  const { currency, received_currency: cur } = screen.batch;
  if (g.diff === 0) return <>{a.same}</>;
  return (
    <>
      {(g.diff < 0 ? a.less : a.over)(
        formatMoneyExact(Math.abs(g.diff), cur ?? currency, locale),
        formatMoneyExact(Math.abs(g.diffSent), currency, locale),
        Math.abs(g.percent),
      )}
    </>
  );
}

/**
 * ما أُرسل وما وصل، والسعران معاً حين تختلف العملة، ثم القبول بسبب. من لا يقبله يرى الأرقام نفسها ومن ينتظر.
 */
export function ArrivedCheck({ screen, onDone }: { screen: BatchScreen; onDone: Settled }) {
  const c = useCopy(TRANSFERS_COPY);
  const x = useCopy(SETTLE_COPY);
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  const b = screen.batch;
  const a = x.arrived;
  const asks = screen.asks;
  const cur = b.received_currency ?? b.currency;
  const sent = screen.expected ?? b.total ?? 0;
  const got = b.received_amount ?? 0;
  // لِمَ يُسأل، لا حالُ السعر وحده: قد يصل المبلغ كلّه وقد أخذت أسرةٌ أكثر من نصيبها.
  const why = asks?.why ?? (b.received_state === "unverified" ? "rate" : "short");
  const far = cur !== b.currency;
  const rate = (n: number) => formatRate({ from: b.currency, to: cur, rate: n }, locale);
  const facts: [string, ReactNode][] = [
    [a.sent, <Cash amount={sent} currency={b.currency} />],
    [a.got, <Cash amount={got} currency={cur} />],
  ];
  if (asks?.before != null && asks.before !== got)
    facts.push([x.before, <Cash amount={asks.before} currency={cur} />]);
  if (!far) {
    if (got < sent)
      facts.push([a.missing, <Cash amount={(sent * 100 - got * 100) / 100} currency={cur} />]);
  } else {
    if (b.received_rate !== null) facts.push([a.rate, rate(b.received_rate)]);
    facts.push([
      a.platform,
      b.platform_rate === null ? (
        a.noPlatform
      ) : (
        <>
          {rate(b.platform_rate)}
          {b.platform_rate_on && (
            <span className="font-normal text-muted-foreground">
              {" "}
              {a.platformOn(formatDate(b.platform_rate_on, locale))}
            </span>
          )}
        </>
      ),
    ]);
    const g = rateGap(screen);
    if (g) {
      facts.push([a.would, <Cash amount={g.should} currency={cur} />]);
      facts.push([a.gap, <RateGap screen={screen} />]);
    }
    if (screen.rate_by) facts.push([a.rateBy, <Signature value={screen.rate_by} />]);
  }
  const mine = screen.can.accept_received;
  return (
    <div className="mt-2 space-y-4" data-arrived={b.received_state}>
      <p className="max-w-3xl text-body leading-8">
        {why === "rate"
          ? `${a.doubt[b.rate_doubt ?? "far"]} ${a.waits}`
          : why === "short"
            ? a.short
            : `${x.why[why]} ${x.until}`}
        {asks?.same && ` ${x.same}`}
      </p>
      {asks && (asks.over.length > 0 || asks.less > 0 || asks.empty > 0) && (
        <ul className="max-w-3xl space-y-1 text-body leading-8" data-asks>
          {asks.over.map((o) => (
            <li key={o.line_no} className="font-semibold">
              {x.over(
                o.line_no,
                formatMoneyExact(o.handed, cur, locale),
                formatMoneyExact(o.share, cur, locale),
              )}
            </li>
          ))}
          {asks.less > 0 && <li>{x.less(asks.less)}</li>}
          {asks.empty > 0 && <li>{x.empty(asks.empty)}</li>}
        </ul>
      )}
      <dl className="grid gap-4 rounded-2xl bg-muted/50 p-4 text-small sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 text-body font-bold">{v}</dd>
          </div>
        ))}
      </dl>
      {mine && <p className="max-w-3xl text-small leading-7">{a.check}</p>}
      <p className="max-w-3xl text-small leading-7 text-muted-foreground">
        {mine ? a.whyYou : a.whyOther}
      </p>
      {mine && (
        <ReasonStep
          main
          button={a.button}
          lead={a.lead}
          yes={a.yes}
          label={a.reason}
          busy={busy}
          refused={refused}
          hook="accept"
          onSend={async (reason) => {
            const done = await send(() =>
              acceptTransferReceived({
                data: { id: b.id, reason, ...(asks?.view && { view: asks.view }) },
              }),
            );
            if (done) await onDone(done.closed ? `${a.done} ${c.allClosed}` : a.done);
            return done !== null;
          }}
        />
      )}
    </div>
  );
}

/** نصيب طفلٍ عاد ناقصاً: يعود باقيه، أو يُسجَّل أنه لن يعود ويقرّره غير من سجّله. */
export function ShortfallCard({ screen, onDone }: { screen: BatchScreen; onDone: Settled }) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const gap = gapOf(screen);
  return (
    <div className="mt-4 space-y-4">
      <ul className="space-y-4">
        {shortRows(screen).map((l) => (
          <li key={l.id} className="space-y-2" data-short-line={l.line_no}>
            <p className="text-body font-bold">
              <Name>{l.child}</Name>
              <span className="font-normal text-muted-foreground"> · {c.line(l.line_no)}</span>
            </p>
            <ShortfallStep line={l} screen={screen} onDone={onDone} />
          </li>
        ))}
      </ul>
      {gap && (
        <ReturnForm
          target={{ batch: screen.batch.id }}
          currency={gap.currency}
          amount={gap.amount}
          button={c.restBack}
          lead={c.recordRestLead(formatMoneyExact(gap.amount, gap.currency, locale))}
          onDone={onDone}
        />
      )}
    </div>
  );
}
