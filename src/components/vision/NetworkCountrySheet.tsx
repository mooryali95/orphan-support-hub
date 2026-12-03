import { Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Fig, ModeBadge } from "@/components/vision/NetworkBits";
import { Bar, useT } from "@/components/vision/VisionKit";
import { flagOf, type NetworkOffice } from "@/data/vision-network";
import { intlOf, useLocale } from "@/lib/locale";
import type { OperatingLink } from "@/lib/vision-links.functions";
import type { NetworkCopy } from "@/routes/vision.network";

export default function CountrySheet({
  c,
  n,
  link,
  fig,
  onClose,
}: {
  c: NetworkCopy;
  n: NetworkOffice | null;
  link?: OperatingLink | undefined;
  fig: NetworkOffice["sim"] | null;
  onClose: () => void;
}) {
  const tr = useT();
  const locale = useLocale();
  return (
    <Sheet open={!!n} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto bg-background sm:max-w-md">
        {n && fig && (
          <>
            <SheetHeader>
              <span aria-hidden="true" className="text-5xl">
                {flagOf(n.code)}
              </span>
              <SheetTitle className="text-2xl font-extrabold text-primary">{tr(n.name)}</SheetTitle>
              <SheetDescription>
                {n.hq ? c.hq : n.city ? `${tr(n.city)} · ${tr(n.type)}` : tr(n.type)}
              </SheetDescription>
              <div className="mb-2">
                <ModeBadge c={c} link={link} sandbox={n.code === "AL"} />
              </div>
            </SheetHeader>
            <div className="space-y-5 px-4 pb-8">
              {link ? (
                <section
                  aria-label={c.realNote}
                  className="rounded-2xl bg-[linear-gradient(160deg,#5b1626,var(--color-wine-deep))] p-4 text-ivory"
                >
                  <dl className="grid grid-cols-2 gap-2 text-center">
                    <Fig v={link.groups} k={c.groups} dark />
                    <Fig v={link.orphans} k={c.orphans} dark />
                  </dl>
                  <p className="mt-3 text-xs text-ivory/75">
                    {link.platform} ·{" "}
                    {c.synced(
                      new Intl.DateTimeFormat(intlOf(locale), {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(link.syncedAt)),
                    )}
                  </p>
                  <p className="mt-2 text-xs text-gold-soft">{c.realNote}</p>
                </section>
              ) : (
                <section aria-label={c.virtualNote} className="rounded-2xl bg-card p-4">
                  <dl className="grid grid-cols-2 gap-2 text-center">
                    <Fig v={fig.groups} k={c.groups} />
                    <Fig v={fig.inQualification} k={c.inQual} />
                    <Fig v={fig.supervisors} k={c.supervisors} />
                    <Fig v={fig.measured} k={c.measured} />
                  </dl>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{c.funding}</span>
                    <Bar pct={fig.funded} className="flex-1 text-primary" />
                    <span className="tabular-nums">{fig.funded}%</span>
                  </div>
                  <p className="mt-3 text-xs leading-6 text-muted-foreground">{c.virtualNote}</p>
                </section>
              )}
              <section aria-label={c.activity}>
                <h3 className="text-sm font-bold text-primary">{c.activity}</h3>
                <p className="mt-1 text-sm leading-7">{tr(n.activity)}</p>
                {n.url ? (
                  <a
                    href={n.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mt-2 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary underline underline-offset-4"
                  >
                    {c.source}: {n.source} ({n.year})
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                ) : (
                  <p className="mt-2 text-xs font-semibold text-primary">
                    {c.source}: {n.source} ({n.year})
                  </p>
                )}
              </section>
              {n.code === "AL" && (
                <Link
                  to="/vision/decision"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-wine px-5 font-semibold text-ivory"
                >
                  {c.openBoard}
                  <ArrowLeft className="size-4 ltr:-scale-x-100" aria-hidden="true" />
                </Link>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
