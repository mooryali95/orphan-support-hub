import { Link } from "@tanstack/react-router";
import { SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useDemo } from "@/lib/demo-mode";
import { defineCopy, useCopy } from "@/lib/locale";
import type { MySponsorship } from "@/lib/sponsorships.functions";
import { trialRoute } from "@/lib/trial-gate";

const COPY = defineCopy("components/sponsorship/ManageSponsorshipLink", {
  ar: { manage: "إدارة الكفالة" },
  en: { manage: "Manage sponsorship" },
});

/** باب شاشة الإدارة وحده: لا يحمل نماذجها ونوافذها إلى صفحةٍ تعرض الرابط (ميزانية الصفحات). */
export function ManageSponsorshipLink({ s }: { s: MySponsorship }) {
  const c = useCopy(COPY);
  const demo = useDemo();
  if (s.status === "cancelled" || s.status === "completed") return null;
  return (
    <Button asChild size="sm" variant="outline" className="min-h-11">
      <Link
        // في التجربة شاشة الإدارة نفسها تحت «جرّب»، على كفالات الجلسة.
        {...(demo
          ? { to: trialRoute(`/try/sponsorships/${encodeURIComponent(s.id)}/manage`) }
          : { to: "/sponsorships/$sponsorshipId/manage", params: { sponsorshipId: s.id } })}
      >
        <SlidersHorizontal className="size-4" strokeWidth={1.75} aria-hidden="true" />
        {c.manage}
      </Link>
    </Button>
  );
}
