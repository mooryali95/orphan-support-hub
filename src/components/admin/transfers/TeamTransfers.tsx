import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { TEAM_TRANSFERS_COPY } from "@/components/admin/transfers/TeamTransfers.copy";
import { useTransferTurns } from "@/components/admin/transfers/TransferTurnsDoor";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { StateChip } from "@/components/ui/state-chip";
import { useDemo } from "@/lib/demo-mode";
import { useCopy } from "@/lib/locale";

const TransferBatches = lazy(() => import("@/components/admin/transfers/TransferBatches"));

/**
 * التحويلات في «بيانات الدولة»: مطويّةٌ كأخواتها، إلا حين تنتظر القارئ خطوة، فتُفتح وحدها ويظهر
 * عددها. من لا دور له في التحويل يراها مطويّةً بلا عدد. و`asked` يزيد مع كلّ ضغطةٍ على بابها في
 * أوّل الصفحة: تُفتح ولو طواها القارئ، ويقف التركيز على عنوانها.
 */
export default function TeamTransfers({
  team,
  asked = 0,
}: {
  team: { code: string; role: string }[];
  asked?: number;
}) {
  const c = useCopy(TEAM_TRANSFERS_COPY);
  const demo = useDemo();
  const [open, setOpen] = useState<boolean | null>(null);
  const { count: n } = useTransferTurns();
  // ما فُتح لخطوةٍ يبقى مفتوحاً بعد آخرها، فلا يُطوى ومن أنهاها لم يقرأ بعدُ أن التحويل اكتمل.
  if (open === null && n > 0) setOpen(true);
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (asked === 0) return;
    setOpen(true);
    box.current?.scrollIntoView({ block: "start" });
    box.current?.querySelector("summary")?.focus({ preventScroll: true });
  }, [asked]);
  if (demo) return null;
  const show = open ?? false;
  return (
    <details
      ref={box}
      open={show}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="scroll-mt-24 rounded-2xl border border-border"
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
