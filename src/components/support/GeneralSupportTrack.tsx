import { Link } from "@tanstack/react-router";

import { MyPledgeImpact } from "@/components/support/MyPledgeImpact";
import { MyPledges } from "@/components/support/MyPledges";
import { Button } from "@/components/ui/button";
import { useGivingCopy } from "@/config/giving-tracks";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/support/GeneralSupportTrack", {
  ar: {
    title: "الدعم العام",
    lead: "عطاءٌ لا يرتبط بطفلٍ بعينه: لمنطقة أو دولة أو مؤسسة. تدفعه دفعةً واحدة حين تتاح طريقة دفعٍ لدولتك، وإلا يُسجَّل تعهّدًا ولا يُخصم شيء.",
  },
  en: {
    title: "General support",
    lead: "Giving not tied to one child: for a region, a country or an organization. You pay it once when a payment method is open for your country; otherwise it is recorded as a pledge and nothing is charged.",
  },
});

/**
 * مسار الدعم العام داخل «أثري»: الكافل نفسه، لا دورٌ آخر. بابا التأهيل والعيني دائمًا،
 * وتعهّداته وأثرها تحتهما إن وُجدت. لا دفع هنا: الدفع في ورقة الدعم نفسها.
 */
export function GeneralSupportTrack({
  hasPledges,
  showImpact = true,
  className,
}: {
  hasPledges: boolean;
  /** false when «أثري» already shows the pledges' impact in its first section and record */
  showImpact?: boolean;
  className?: string;
}) {
  const c = useCopy(COPY);
  const g = useGivingCopy();
  return (
    <section aria-labelledby="general-support" className={cn("mt-10", className)}>
      <h2 id="general-support" className="text-xl font-bold">
        {c.title}
      </h2>
      <p className="mt-1 text-sm leading-7 text-muted-foreground">{c.lead}</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {(["qualification", "in_kind"] as const).map((k) => (
          <li
            key={k}
            className="flex flex-col gap-2 rounded-2xl bg-card p-4 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]"
          >
            <strong className="text-sm">{g.tracks[k].name}</strong>
            <span className="flex-1 text-sm leading-7 text-muted-foreground">
              {g.tracks[k].promise}
            </span>
            <Button asChild variant="outline" className="min-h-11 self-start">
              <Link to="/support" search={{ kind: k }}>
                {g.tracks[k].cta}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
      {hasPledges && (
        <div className="mt-6">
          <MyPledges />
          {showImpact && <MyPledgeImpact />}
        </div>
      )}
    </section>
  );
}
