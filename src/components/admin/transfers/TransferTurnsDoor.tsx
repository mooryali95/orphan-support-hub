import { useQuery } from "@tanstack/react-query";

import { TEAM_TRANSFERS_COPY } from "@/components/admin/transfers/TeamTransfers.copy";
import { DirIcon } from "@/components/ui/dir-icon";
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
  return (
    <button
      type="button"
      data-transfer-door
      onClick={onOpen}
      className="flex min-h-11 w-full items-center justify-between gap-4 rounded-2xl border-2 border-primary/50 bg-primary/5 p-4 text-start transition-colors duration-(--duration-fast) hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="min-w-0">
        <span className="block text-body font-bold">{c.turnsCount(count)}</span>
        <span className="block text-small leading-7 text-muted-foreground">{c.title}</span>
      </span>
      <DirIcon sense="forward" kind="arrow" aria-hidden="true" className="size-4 shrink-0" />
    </button>
  );
}
