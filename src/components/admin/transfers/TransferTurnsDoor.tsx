import { useQuery } from "@tanstack/react-query";

import { TEAM_TRANSFERS_COPY } from "@/components/admin/transfers/TeamTransfers.copy";
import { WorkDoor } from "@/components/admin/WorkDoor";
import { useDemo } from "@/lib/demo-mode";
import { useCopy } from "@/lib/locale";
import { getTransferTurns } from "@/lib/transfers.functions";

/**
 * كم خطوةً في التحويل تنتظر القارئ. `waiting`: لم يصل الجواب بعد، فما تحت الباب يُمسك صفوفه كي لا يهبط
 * الباب عليها والإصبع فوقها. وما تعثّر مرّةً لا يُمسك شيئاً.
 */
export function useTransferTurns(): { count: number; waiting: boolean } {
  const demo = useDemo();
  const turns = useQuery({
    queryKey: ["transfers", "turns"],
    queryFn: () => getTransferTurns(),
    enabled: !demo,
  });
  return {
    count: turns.data?.ok ? turns.data.data.length : 0,
    waiting: turns.isLoading && turns.failureCount === 0,
  };
}

/**
 * بابٌ في أوّل الصفحة إلى خطوةٍ في التحويل تنتظر القارئ: قسمها أسفل صفحةٍ طويلة أو في لسانٍ آخر،
 * ولا يصل بها إشعار. يغيب حين لا تنتظره خطوة.
 */
export function TransferTurnsDoor({ count, onOpen }: { count: number; onOpen: () => void }) {
  const c = useCopy(TEAM_TRANSFERS_COPY);
  if (count === 0) return null;
  return <WorkDoor mark="transfer" title={c.turnsCount(count)} where={c.title} onOpen={onOpen} />;
}
