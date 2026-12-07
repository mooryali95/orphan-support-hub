import { lazy, Suspense } from "react";

import type { SponsorshipLedger } from "@/lib/ledger.functions";
import type { InKindImpact, QualificationImpact } from "@/lib/support-impact";

const ImpactConstellation = lazy(() =>
  import("@/components/impact/constellation/ImpactConstellation").then((m) => ({
    default: m.ImpactConstellation,
  })),
);

/**
 * موضع «كوكبة أثرك» في «أثري» (`docs/design/impact-constellation.ar.md`): بين بطاقات الأنواع
 * و«سجلّ الأثر»، فالسجلّ تحتها بديلها النصّي الكامل. تُستورد الكوكبة كسولاً هنا وحده (قطعةٌ
 * مستقلّة خارج ميزانية الصفحة)، ولا تُرسم قبل أن تصل سجلّات الكفالة، فلا هيكل ولا قفزة.
 */
export function ConstellationSlot({
  ledgers,
  qualification = [],
  inKind = [],
  sample,
  className,
}: {
  /** the sponsor's own ledgers; empty while they load */
  ledgers: readonly SponsorshipLedger[];
  qualification?: readonly QualificationImpact[];
  inKind?: readonly InKindImpact[];
  /** trial: sample data, labelled «عيّنة» by the constellation itself */
  sample?: boolean;
  className?: string;
}) {
  if (ledgers.length + qualification.length + inKind.length === 0) return null;
  return (
    <Suspense fallback={null}>
      <ImpactConstellation
        ledgers={ledgers}
        qualification={qualification}
        inKind={inKind}
        {...(sample ? { sample } : {})}
        {...(className ? { className } : {})}
      />
    </Suspense>
  );
}
