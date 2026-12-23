import { useState } from "react";

import { TRANSFERS_COPY } from "@/components/admin/transfers/copy";
import { Cash } from "@/components/admin/transfers/parts";
import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { useCopy, useLocale } from "@/lib/locale";
import { sayMovedMonths, type MovedChild } from "@/lib/transfers.functions";

/**
 * أشهرٌ دُفعت لطفلٍ عند جهةٍ لم يُفتح تحويلها ثم انتقل: أسُوّيت باليد أم لم تُسوَّ؟ لا يعرفها النظام، فلا
 * يُرسلها حتى يقول مديرٌ بسبب. وما قيل يبقى هنا مدّةً ليُصحَّح ما لم يدخل تحويلاً.
 */
export function MovedMonths({ m, onDone }: { m: MovedChild; onDone: (text: string) => void }) {
  const c = useCopy(TRANSFERS_COPY);
  const locale = useLocale();
  const settled = useSend();
  const send = useSend();
  const [off, setOff] = useState<readonly string[]>([]);
  const picked = m.months.map((x) => x.id).filter((id) => !off.includes(id));
  const say = async (step: typeof send, answer: "send" | "outside", reason: string) => {
    const done = await step.send(() =>
      sayMovedMonths({ data: { child: m.child_id, months: picked, answer, reason } }),
    );
    if (done) onDone(c.movedSaid[answer]);
    return done !== null;
  };
  return (
    <li
      className="space-y-3 rounded-2xl border border-border p-4 leading-7"
      data-moved={m.decision ?? "open"}
    >
      <p>
        <b>
          <bdi>{m.child}</bdi>
        </b>
        <span className="block text-muted-foreground">
          {c.movedFrom(m.from ?? c.movedFromOld, m.org ?? c.movedFromOld)}
        </span>
        {m.decision && <span className="block">{c.movedSaid[m.decision]}</span>}
      </p>
      <fieldset>
        <legend className="font-semibold">{c.movedMonths}</legend>
        {m.months.map((x) => (
          <label key={x.id} className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary"
              checked={!off.includes(x.id)}
              onChange={(e) =>
                setOff((v) => (e.target.checked ? v.filter((id) => id !== x.id) : [...v, x.id]))
              }
            />
            <span>
              {monthLabel(x.month, locale)} · <Cash amount={x.amount} currency={x.currency} />
            </span>
          </label>
        ))}
      </fieldset>
      {picked.length === 0 ? (
        <p className="text-muted-foreground">{c.movedPick}</p>
      ) : (
        <div className="flex flex-wrap gap-3">
          {m.decision !== "outside" && (
            <ReasonStep
              button={c.movedSettled}
              lead={c.movedSettledLead}
              yes={c.movedSettled}
              busy={settled.busy}
              refused={settled.refused}
              hook="moved-outside"
              onSend={(reason) => say(settled, "outside", reason)}
            />
          )}
          {m.decision !== "send" && (
            <ReasonStep
              button={c.movedSend}
              lead={c.movedSendLead}
              yes={c.movedSend}
              busy={send.busy}
              refused={send.refused}
              hook="moved-send"
              onSend={(reason) => say(send, "send", reason)}
            />
          )}
        </div>
      )}
    </li>
  );
}
