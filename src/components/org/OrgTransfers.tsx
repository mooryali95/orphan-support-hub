import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense } from "react";

import { ORG_TRANSFERS_HEAD } from "@/components/org/OrgTransfers.copy";
import { PanelSkeleton } from "@/components/ui/panel-state";
import { useDemo } from "@/lib/demo-mode";
import { useCopy } from "@/lib/locale";
import { getOrgTransfers } from "@/lib/transfers.functions";

const OrgBatches = lazy(() => import("@/components/org/transfers/OrgBatches"));

/**
 * تحويلات الكفالات في صفحة الجهة الميدانية. هذا الغلاف يقرأ ويكتب العنوان فقط؛ وشاشة التسليم تُحمَّل
 * حين يكون للجهة تحويل، أو حين يتعذّر الجواب فيلزم أن يُقال لماذا.
 */
function Screen({ country }: { country?: string | undefined }) {
  const c = useCopy(ORG_TRANSFERS_HEAD);
  const q = useQuery({ queryKey: ["org-transfers"], queryFn: () => getOrgTransfers() });
  const res = q.data;
  const none = res?.ok === true && res.data.batches.length === 0;
  return (
    <section
      aria-labelledby="org-transfers-title"
      className="mb-10 space-y-4"
      data-org-transfers
      data-transfer-state={q.isPending ? "loading" : res?.ok ? "ready" : "failed"}
    >
      <header>
        <h2 id="org-transfers-title" className="text-h2 font-bold">
          {c.title}
        </h2>
        <p className="mt-1 max-w-3xl text-small leading-7 text-muted-foreground">
          {none ? c.empty : c.lead}
        </p>
      </header>
      {q.isPending ? (
        <PanelSkeleton shape="block" />
      ) : (
        !none && (
          <Suspense fallback={<PanelSkeleton shape="block" />}>
            <OrgBatches country={country} />
          </Suspense>
        )
      )}
    </section>
  );
}

export default function OrgTransfers({ country }: { country?: string | undefined }) {
  const demo = useDemo();
  return demo ? null : <Screen country={country} />;
}
