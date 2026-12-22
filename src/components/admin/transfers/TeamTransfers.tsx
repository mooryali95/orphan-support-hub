import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";

import { TEAM_TRANSFERS_COPY } from "@/components/admin/transfers/TeamTransfers.copy";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { StateChip } from "@/components/ui/state-chip";
import { useDemo } from "@/lib/demo-mode";
import { useCopy } from "@/lib/locale";
import { getTransferTurns } from "@/lib/transfers.functions";

const TransferBatches = lazy(() => import("@/components/admin/transfers/TransferBatches"));

/**
 * التحويلات في «بيانات الدولة»: مطويّةٌ كأخواتها، إلا حين تنتظر القارئ خطوة، فتُفتح وحدها ويظهر
 * عددها. من لا دور له في التحويل يراها مطويّةً بلا عدد.
 */
export default function TeamTransfers({ team }: { team: { code: string; role: string }[] }) {
  const c = useCopy(TEAM_TRANSFERS_COPY);
  const demo = useDemo();
  const [open, setOpen] = useState<boolean | null>(null);
  const turns = useQuery({
    queryKey: ["transfers", "turns"],
    queryFn: () => getTransferTurns(),
    enabled: !demo,
  });
  if (demo) return null;
  const n = turns.data?.ok ? turns.data.data.length : 0;
  const show = open ?? n > 0;
  return (
    <details
      open={show}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="rounded-2xl border border-border"
      data-team-transfers
    >
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-3 px-4 py-3 font-bold">
        {c.title}
        {n > 0 && (
          <StateChip tone="warning" className="text-caption">
            {c.turnsCount(n)}
          </StateChip>
        )}
      </summary>
      {show && (
        <div className="border-t border-border p-4">
          <Suspense fallback={<PanelSkeleton shape="block" />}>
            <TransferBatches team={team} />
          </Suspense>
        </div>
      )}
    </details>
  );
}
