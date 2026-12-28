import { useState } from "react";

import { Field, RefusalNote } from "@/components/admin/transfers/parts";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { ORG_TRANSFERS_COPY } from "@/components/org/transfers/copy";
import { ORG_EXTRAS_COPY } from "@/components/org/transfers/extras.copy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, formatMoneyExact } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import { lastHanded, readMoney, riyadhToday, type OrgBatch, type OrgRow } from "@/lib/transfers";
import { recordOrgLate, withdrawHandover } from "@/lib/transfers.functions";

const LINK =
  "h-auto min-h-11 min-w-11 justify-start px-0 text-start whitespace-normal underline underline-offset-4";

/** تحويلٌ اكتمل ثم وصل باقيه: يُكتب ما وصل وحده بيومه، فيُفتح حتى يقبله مدير. */
export function LateMoney({
  batch: b,
  onSaved,
}: {
  batch: OrgBatch;
  onSaved: () => Promise<void>;
}) {
  const c = useCopy(ORG_TRANSFERS_COPY);
  const x = useCopy(ORG_EXTRAS_COPY);
  const { busy, refused, send, setRefused } = useSend();
  const [open, setOpen] = useState(false);
  const [sum, setSum] = useState("");
  const [on, setOn] = useState(riyadhToday());
  const cur = b.received_currency ?? b.currency;
  if (!open)
    return (
      <Button type="button" variant="link" className={LINK} data-late onClick={() => setOpen(true)}>
        {x.late}
      </Button>
    );
  return (
    <form
      className="w-full space-y-4 rounded-2xl border border-border p-4"
      data-late-form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const amount = readMoney(sum, cur);
        if (!amount) return setRefused({ code: "bad_amount", more: {} });
        void send(() => recordOrgLate({ data: { id: b.id, on, amount } })).then(
          (done) => done && onSaved(),
        );
      }}
    >
      <p className="leading-7">
        <b className="block">{x.late}</b>
        {x.lateLead}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={x.lateAmount(cur)}>
          {(p) => (
            <Input
              {...p}
              autoFocus
              className="mt-1"
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              value={sum}
              onChange={(e) => setSum(e.target.value)}
            />
          )}
        </Field>
        <Field label={c.day}>
          {(p) => (
            <Input
              {...p}
              type="date"
              className="mt-1"
              min={b.transferred_on}
              max={riyadhToday()}
              value={on}
              onChange={(e) => setOn(e.target.value)}
            />
          )}
        </Field>
      </div>
      <RefusalNote refused={refused} />
      <div className="grid gap-2 sm:flex">
        <Button type="submit" disabled={busy}>
          {busy ? c.wait : c.save1}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {c.cancel}
        </Button>
      </div>
    </form>
  );
}

/** سُجّل تسليمٌ لم يقع: يُسحب آخرُه وحده، وما أُكّد قبله يبقى. */
export function Withdraw({
  row,
  onDone,
}: {
  row: OrgRow;
  onDone: (said: (child: string) => string) => Promise<void>;
}) {
  const c = useCopy(ORG_TRANSFERS_COPY);
  const x = useCopy(ORG_EXTRAS_COPY);
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button
        type="button"
        variant="link"
        className={LINK}
        data-withdraw
        onClick={() => setOpen(true)}
      >
        {x.withdraw}
      </Button>
    );
  return (
    <div className="space-y-3 rounded-2xl border border-border p-4 text-small" data-withdraw-form>
      <p className="leading-7">
        {row.slip_refused || !row.handed_on || !row.handed_currency
          ? x.withdrawBack
          : x.withdrawLead(
              c.handedAt(
                formatMoneyExact(
                  lastHanded(row.handed_amount, row.parts),
                  row.handed_currency,
                  locale,
                ),
                formatDate(row.handed_on, locale),
              ),
            )}
      </p>
      <RefusalNote refused={refused} />
      <div className="grid gap-2 sm:flex">
        <Button
          type="button"
          autoFocus
          disabled={busy}
          onClick={() =>
            void send(() => withdrawHandover({ data: { row: row.id } })).then(
              (done) => done && onDone(x.withdrawn),
            )
          }
        >
          {busy ? c.wait : x.withdrawYes}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          {c.cancel}
        </Button>
      </div>
    </div>
  );
}
