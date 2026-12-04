import { Link, useRouterState } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { defineCopy, useCopy } from "@/lib/locale";
import { ABOVE_TAB_BAR, showsSponsorCta } from "@/lib/mobile-tabs";
import { useOverlayOpen } from "@/lib/overlay-open";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/mobile/MobileSponsorCta", {
  ar: { cta: "اكفل طفلًا", region: "اكفل طفلًا بعينه" },
  en: { cta: "Sponsor a child", region: "Sponsor one specific child" },
});

/**
 * زرّ «اكفل طفلًا» لاصقٌ فوق الشريط السفلي على الهاتف وحده (`md:hidden`)، بحشوة المنطقة
 * الآمنة (من ABOVE_TAB_BAR)؛ يختفي متى فُتحت ورقة أو حوار، أو حين يطلب المستدعي إخفاءه (ورقة الدعم في البطاقة).
 * الكفالة المادية لطفلٍ بعينه دائماً، فيقود إلى دليل الأطفال.
 */
export function MobileSponsorCta({ hidden = false }: { hidden?: boolean }) {
  const c = useCopy(COPY);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const overlay = useOverlayOpen();
  if (hidden || overlay || !showsSponsorCta(pathname)) return null;
  return (
    <div
      role="region"
      aria-label={c.region}
      data-mobile-sponsor-cta
      className={cn(
        "sticky z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur md:hidden print:hidden",
        ABOVE_TAB_BAR,
      )}
    >
      <Button asChild size="lg" className="h-11 min-h-11 w-full">
        <Link to="/orphans">{c.cta}</Link>
      </Button>
    </div>
  );
}
