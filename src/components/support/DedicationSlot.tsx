import { lazy, Suspense, type ComponentProps } from "react";

import type DedicationChoice from "@/components/support/DedicationChoice";

const LazyDedicationChoice = lazy(() => import("@/components/support/DedicationChoice"));

/** «عمّن هذا العطاء؟» كسولاً، بمكانٍ محجوزٍ لسطره المطويّ فلا يقفز ما تحته حين يصل. */
export function DedicationSlot(props: ComponentProps<typeof DedicationChoice>) {
  return (
    <Suspense fallback={<div aria-hidden="true" className="min-h-[46px]" />}>
      <LazyDedicationChoice {...props} />
    </Suspense>
  );
}
