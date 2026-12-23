import { useState } from "react";

import { TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { Field } from "@/components/admin/transfers/parts";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { SELECT, useSend } from "@/components/admin/transfers/use-transfer";
import { useCopy } from "@/lib/locale";
import { HOLD_REASONS, type HoldReason } from "@/lib/transfers";
import { setTransferHold } from "@/lib/transfers.functions";

export type HoldTarget = { scope: "org" | "child" | "payment" | "guest"; id: string; text: string };

/**
 * حجزٌ بقرار: سببٌ من أربعة وملاحظة لمن يرفعه. «حماية الطفل» يختاره مسؤول الحماية وحده، والقاعدة
 * ترفض غيره بكلماتها.
 */
export function HoldForm({
  button,
  targets,
  officer = true,
  quiet = false,
  onDone,
}: {
  button: string;
  targets: HoldTarget[];
  /** حين نعرف أن القارئ ليس مسؤول الحماية لا نعرض عليه سبباً يُرفض. */
  officer?: boolean;
  quiet?: boolean;
  onDone: (alreadySent: number) => void | Promise<void>;
}) {
  const c = useCopy(TRANSFERS_COPY);
  const codes = useCopy(TRANSFER_CODES_COPY);
  const { busy, refused, send } = useSend();
  const [at, setAt] = useState(0);
  const [why, setWhy] = useState<HoldReason>("review");
  const target = targets[at] ?? targets[0];
  if (!target) return null;
  return (
    <ReasonStep
      quiet={quiet}
      button={button}
      yes={c.holdYes}
      label={c.holdNote}
      busy={busy}
      refused={refused}
      hook="hold"
      onSend={async (note) => {
        const done = await send(() =>
          setTransferHold({ data: { scope: target.scope, id: target.id, reason: why, note } }),
        );
        if (done) await onDone(done.already_sent ?? 0);
        return done !== null;
      }}
    >
      {targets.length > 1 && (
        <Field label={c.holdWhat}>
          {(p) => (
            <select
              {...p}
              className={SELECT}
              value={at}
              onChange={(e) => setAt(Number(e.target.value))}
            >
              {targets.map((t, i) => (
                <option key={t.scope + t.id} value={i}>
                  {t.text}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      <Field label={c.holdReason}>
        {(p) => (
          <select
            {...p}
            className={SELECT}
            value={why}
            onChange={(e) => setWhy(e.target.value as HoldReason)}
          >
            {HOLD_REASONS.filter((r) => officer || r !== "safeguarding").map((r) => (
              <option key={r} value={r}>
                {codes.hold[r]}
              </option>
            ))}
          </select>
        )}
      </Field>
    </ReasonStep>
  );
}
