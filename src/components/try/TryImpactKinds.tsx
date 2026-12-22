import { Link } from "@tanstack/react-router";

import { SupportKindCards } from "@/components/impact/SupportKindCards";
import { DedicationLine } from "@/components/support/DedicationLine";
import { TryTimeBar } from "@/components/try/TryTimeBar";
import { Button } from "@/components/ui/button";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import type { InKindImpact, QualificationImpact, SupportKind } from "@/lib/support-impact";
import { tryPledgeReaches } from "@/lib/try-reach";
import type { TryPledge } from "@/lib/try-support";

const COPY = defineCopy("components/try/TryImpactKinds", {
  ar: {
    fromMap: "ادعم من الخريطة",
    reachTitle: "ما يمثّله مبلغ تعهّدك",
    reachNote: "أرقامٌ نموذجية، وهي نفسها في ورقة الدعم وفي قاعة الأثر.",
    aheadHint: {
      qualification: "اضغط «قدّم شهراً» لترى الجلسات تتوالى والقياس يقع.",
      in_kind: "اضغط «قدّم شهراً» لترى المكتب يجهّز تعهّدك ثم يصل مستند تسليمه.",
    } satisfies Record<SupportKind, string>,
  },
  en: {
    fromMap: "Support from the map",
    reachTitle: "What your pledge amount stands for",
    reachNote: "Sample figures, the same ones the support sheet and the impact hall show.",
    aheadHint: {
      qualification:
        "Press “Advance a month” to see the sessions follow and the measurement take place.",
      in_kind:
        "Press “Advance a month” to see the office prepare your pledge, then its delivery document arrive.",
    } satisfies Record<SupportKind, string>,
  },
});

/**
 * بطاقتا التأهيل والعيني في القسم الأوّل من «أثري» التجربة: المنظر المشترك بنماذج التجربة
 * الموسومة وشريط «قدّم شهراً»، ثم ما يمثّله مبلغ التعهّد. لا بطاقة لنوعٍ لا تعهّد منه.
 */
export function TrySupportCards({
  qualification,
  inKind,
  pledges,
  ahead,
  onAhead,
}: {
  qualification: QualificationImpact[];
  inKind: InKindImpact[];
  /** the recorded pledges themselves: their reach is worded by `@/lib/try-reach`, as elsewhere */
  pledges: TryPledge[];
  ahead: number;
  onAhead: (n: number) => void;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  if (qualification.length + inKind.length === 0) return null;
  // the same function the support sheet and the hall call for the same pledge
  const reaches = (["qualification", "in_kind"] as const).flatMap((kind) =>
    tryPledgeReaches(pledges, kind, locale),
  );
  const bar = (kind: SupportKind) => (
    <TryTimeBar ahead={ahead} onAhead={onAhead} hint={c.aheadHint[kind]} />
  );
  return (
    <>
      <SupportKindCards
        sample
        qualification={qualification}
        inKind={inKind}
        qualificationExtra={bar("qualification")}
        {...(qualification.length === 0 ? { inKindExtra: bar("in_kind") } : {})}
      />
      {reaches.length > 0 && (
        <section
          aria-labelledby="try-impact-reach"
          className="mt-3 rounded-2xl border border-border bg-card p-4 sm:p-5"
          data-try-impact-reach
        >
          <h3 id="try-impact-reach" className="text-body font-bold">
            {c.reachTitle}
          </h3>
          <p className="mt-1 text-caption leading-5 text-muted-foreground">{c.reachNote}</p>
          <ul className="mt-3 space-y-2">
            {reaches.map((r) => (
              <li
                key={r.id}
                className="rounded-xl border border-border bg-muted/40 px-3 py-2 text-caption leading-5"
                data-try-reach
              >
                <b className="block text-small text-foreground">{r.head}</b>
                <span className="text-muted-foreground">{r.line}</span>
                <DedicationLine
                  relation={pledges.find((p) => p.id === r.id)?.dedication}
                  className="text-caption"
                />
              </li>
            ))}
          </ul>
          <Button asChild variant="outline" className="mt-4">
            <Link to="/try/support">{c.fromMap}</Link>
          </Button>
        </section>
      )}
    </>
  );
}
