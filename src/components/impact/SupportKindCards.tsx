import type { ReactNode } from "react";

import { InKindImpactView } from "@/components/impact/InKindImpactView";
import { QualificationImpactView } from "@/components/impact/QualificationImpactView";
import type { InKindImpact, QualificationImpact } from "@/lib/support-impact";

/**
 * بطاقات الأنواع الأخرى في القسم الأوّل من «أثري»: بطاقة برنامج للتأهيل (تطوّرٌ يُقاس) وبطاقة
 * تسليم للعيني (تسليمٌ بمستند)، بعد بطاقات الأطفال. لا بطاقة لنوعٍ لا يملكه الداعم.
 */
export function SupportKindCards({
  qualification,
  inKind,
  sample,
  qualificationExtra,
  inKindExtra,
  className,
}: {
  qualification: QualificationImpact[];
  inKind: InKindImpact[];
  sample?: boolean;
  /** a control strip under each view's lead (the trial's «قدّم شهراً») */
  qualificationExtra?: ReactNode;
  inKindExtra?: ReactNode;
  className?: string;
}) {
  if (qualification.length + inKind.length === 0) return null;
  return (
    <div className={className} data-kind-cards>
      <div className="grid gap-3">
        {qualification.length > 0 && (
          <QualificationImpactView items={qualification} {...(sample ? { sample } : {})}>
            {qualificationExtra}
          </QualificationImpactView>
        )}
        {inKind.length > 0 && (
          <InKindImpactView items={inKind} {...(sample ? { sample } : {})}>
            {inKindExtra}
          </InKindImpactView>
        )}
      </div>
    </div>
  );
}
