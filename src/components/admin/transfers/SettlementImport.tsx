import { Download, FileUp } from "lucide-react";
import { useId, useRef, useState } from "react";

import { TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { DoneNote, RefusalNote } from "@/components/admin/transfers/parts";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { Button } from "@/components/ui/button";
import { formatDate, formatMoneyExact, isolate } from "@/lib/format";
import { useCopy, useLocale } from "@/lib/locale";
import {
  SETTLEMENT_COLUMNS,
  SETTLEMENT_MAX_BYTES,
  SETTLEMENT_TEMPLATE,
} from "@/lib/transfer-settlement";
import {
  importSettlement,
  voidSettlement,
  type OldProof,
  type SettlementOutcome,
} from "@/lib/transfers.functions";

/**
 * كشف مزوّد الدفع: يُختار فيُراجع فوراً ولا يُحفظ، ثم زرٌّ واحد يحفظ ما صحّ. ما رُدّ يُقال فيه سببه وما
 * يُفعل، والمكرّر لا يُعدّ خطأً.
 */
const FINE = new Set(["created", "duplicate"]);

function Old({ old, onVoid }: { old: OldProof; onVoid: () => void }) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const { busy, refused, send } = useSend();
  return (
    <div className="mt-2 space-y-2">
      <p className="text-muted-foreground">
        {c.old(
          formatMoneyExact(old.net, old.currency, locale),
          formatDate(old.settled_on, locale),
          isolate(old.payout_ref ?? ""),
        )}
      </p>
      {old.in_batch ? (
        <p>{c.oldInBatch}</p>
      ) : (
        <ReasonStep
          button={c.voidOld}
          lead={c.voidLead}
          yes={c.voidYes}
          busy={busy}
          refused={refused}
          hook="void"
          onSend={async (reason) => {
            const done = await send(() => voidSettlement({ data: { id: old.id, reason } }));
            if (done) onVoid();
            return done !== null;
          }}
        />
      )}
    </div>
  );
}

export function SettlementImport({
  admin,
  onSaved,
}: {
  admin: boolean;
  onSaved: () => void | Promise<void>;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const codes = useCopy(TRANSFER_CODES_COPY);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { busy, refused, send, setRefused } = useSend();
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [out, setOut] = useState<SettlementOutcome | null>(null);
  const [note, setNote] = useState("");

  async function pick(f: File | undefined) {
    if (!f) return;
    setOut(null);
    setNote("");
    setFile(null);
    if (f.size > SETTLEMENT_MAX_BYTES) return setRefused({ code: "too_large", more: {} });
    const csv = await f.text();
    setFile({ name: f.name, csv });
    const seen = await send(() => importSettlement({ data: { csv, dry: true } }));
    if (seen) setOut(seen);
  }
  const problems = out?.rows.filter((r) => !FINE.has(r.code)) ?? [];
  return (
    <div className="space-y-4 text-small" data-settlement-import>
      <p className="max-w-3xl leading-7">{c.importLead}</p>
      <p className="max-w-3xl leading-7">{c.importWho}</p>
      <p className="flex flex-wrap gap-1.5">
        {SETTLEMENT_COLUMNS.map((x) => (
          <code key={x} dir="ltr" className="rounded-md bg-muted px-2 py-0.5 text-caption">
            {x}
          </code>
        ))}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          id={id}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = ""; // الملفّ نفسه بعد تصحيحه يُقرأ من جديد
          }}
        />
        <Button type="button" disabled={busy} onClick={() => input.current?.click()} data-pick-csv>
          <FileUp aria-hidden="true" />
          {file ? c.fileOther : c.file}
        </Button>
        <Button asChild variant="outline">
          <a
            download="settlement-template.csv"
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(SETTLEMENT_TEMPLATE)}`}
          >
            <Download aria-hidden="true" />
            {c.template}
          </a>
        </Button>
        {file && (
          <span className="min-w-0 break-all">
            <bdi>{file.name}</bdi>
          </span>
        )}
      </div>
      <div role="status">{busy && !out && <p>{c.checking}</p>}</div>
      <RefusalNote refused={refused} />
      <DoneNote>{note}</DoneNote>
      {out && (
        <div className="space-y-4 rounded-2xl border border-border p-4">
          <p role="status" className="text-body font-bold" data-checked={out.created}>
            {out.created > 0
              ? c.checked(out.created, out.rows.length)
              : problems.length > 0
                ? c.checkedBad
                : c.checkedNone}
          </p>
          {problems.length > 0 && (
            <ul className="divide-y divide-border">
              {problems.map((r) => {
                const t = codes.row[r.code] ?? codes.row.bad_row;
                return (
                  <li key={r.row} className="py-3 leading-7" data-settlement-row={r.code}>
                    <p>
                      <b>{c.rowNo(r.row)}</b> <bdi dir="ltr">{r.ref}</bdi>
                    </p>
                    <p>
                      {typeof t.what === "function" ? t.what(1, "", "") : t.what} {t.next}
                    </p>
                    {r.old &&
                      (admin ? (
                        <Old
                          old={r.old}
                          onVoid={() => {
                            setOut(null);
                            setFile(null);
                            setNote(c.voided);
                          }}
                        />
                      ) : (
                        <p className="text-muted-foreground">{c.oldAdmin}</p>
                      ))}
                  </li>
                );
              })}
            </ul>
          )}
          {out.created > 0 && file && (
            <Button
              type="button"
              size="lg"
              disabled={busy}
              className="w-full sm:w-auto"
              data-save-csv
              onClick={() =>
                void send(() => importSettlement({ data: { csv: file.csv, dry: false } })).then(
                  async (done) => {
                    if (!done) return;
                    setOut(null);
                    setFile(null);
                    setNote(c.saved(done.created));
                    await onSaved();
                  },
                )
              }
            >
              {busy ? c.wait : c.commit(out.created)}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
