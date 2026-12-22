import { lazy, Suspense, type ComponentProps } from "react";

import type DedicationChoice from "@/components/support/DedicationChoice";
import { useHydrated } from "@/hooks/useHydrated";

const LazyDedicationChoice = lazy(() => import("@/components/support/DedicationChoice"));

const PLACE = <div aria-hidden="true" className="min-h-[46px]" />;

/**
 * «عمّن هذا العطاء؟» كسولاً، بمكانٍ محجوزٍ لسطره المطويّ فلا يقفز ما تحته حين يصل.
 *
 * الخادم يحجز المكان ولا يرسم السطر: لو رسمه لأسقطه React وأعاد رسمه حين تتحدّث الصفحة قبل
 * وصول القطعة، فينطوي ما فتحه الداعم ويضيع تركيزه. فلا يظهر إلا حين يستطيع أن يجيب.
 */
export function DedicationSlot(props: ComponentProps<typeof DedicationChoice>) {
  if (!useHydrated()) return PLACE;
  return (
    <Suspense fallback={PLACE}>
      <LazyDedicationChoice {...props} />
    </Suspense>
  );
}
