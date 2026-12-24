import { useState } from "react";

import { BATCH_LOG_COPY } from "@/components/admin/transfers/BatchLog.copy";
import { Field, RefusalNote, Said } from "@/components/admin/transfers/parts";
import { useSaid, useSend } from "@/components/admin/transfers/use-transfer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCopy } from "@/lib/locale";
import { riyadhToday } from "@/lib/transfers";
import { exportTransfers } from "@/lib/transfers.functions";

/** أسطر التحويلات بين يومين في ملفّ، لمن يطابقها بكشف البنك. */
export default function TransferExport({ country }: { country: string }) {
  const c = useCopy(BATCH_LOG_COPY);
  const { busy, refused, send } = useSend();
  const { note, setNote, box, say } = useSaid();
  const today = riyadhToday();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  return (
    <form
      className="space-y-4 text-small"
      data-transfer-export
      onSubmit={(e) => {
        e.preventDefault();
        setNote("");
        void send(() => exportTransfers({ data: { country, from, to } })).then((done) => {
          if (!done) return;
          if (done.count === 0) return say(c.none);
          const url = URL.createObjectURL(new Blob([done.csv], { type: "text/csv;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url;
          a.download = `transfers-${country}-${from}-${to}.csv`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          say(c.done(done.count));
        });
      }}
    >
      <p className="max-w-3xl leading-7">{c.exportLead}</p>
      <div className="grid max-w-xl gap-4 sm:grid-cols-2">
        <Field label={c.from}>
          {(p) => (
            <Input
              {...p}
              type="date"
              required
              className="mt-1"
              max={to}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          )}
        </Field>
        <Field label={c.to}>
          {(p) => (
            <Input
              {...p}
              type="date"
              required
              className="mt-1"
              max={today}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          )}
        </Field>
      </div>
      <RefusalNote refused={refused} />
      <Button type="submit" disabled={busy}>
        {busy ? c.wait : c.run}
      </Button>
      <Said box={box}>{note}</Said>
    </form>
  );
}
