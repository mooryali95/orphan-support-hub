import { ReasonStep } from "@/components/admin/transfers/ReasonStep";
import { useSend } from "@/components/admin/transfers/use-transfer";
import { useCopy } from "@/lib/locale";
import { endRequest, withdrawRecording } from "@/lib/transfers.functions";

import { RECONCILE_COPY } from "./transfer-reconcile-copy";

/**
 * طريق الرجوع في مطابقة التحويل: ما سُجّل على غير طلب صاحبه يُسحب قبل أن يؤكّده الثاني، والطلب الذي لم يصل
 * منه شيء يُغلق. كلاهما بسببٍ مكتوب وجلسةٍ بخطوتين.
 */
export default function TransferWayOut({
  id,
  recorded,
  ended,
  onDone,
}: {
  id: string;
  recorded: boolean;
  /** أُغلق الطلب من قبل: لا يُغلق ثانية. */
  ended: boolean;
  onDone: (said: string) => void;
}) {
  const c = useCopy(RECONCILE_COPY);
  const { busy, refused, send } = useSend();
  if (!recorded && ended) return null;
  return (
    <ReasonStep
      quiet
      button={recorded ? c.withdraw : c.end}
      lead={recorded ? c.withdrawLead : c.endLead}
      yes={recorded ? c.withdrawYes : c.endYes}
      danger={!recorded}
      busy={busy}
      refused={refused}
      hook={recorded ? "withdraw-recording" : "end-request"}
      onSend={async (reason) => {
        const done = await send(() =>
          (recorded ? withdrawRecording : endRequest)({ data: { id, reason } }),
        );
        if (done) onDone(recorded ? c.withdrawn : c.ended);
        return done !== null;
      }}
    />
  );
}
