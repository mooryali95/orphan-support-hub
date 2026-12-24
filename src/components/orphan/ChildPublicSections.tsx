import { useEffect, useState, type ReactNode } from "react";
import { Clock } from "lucide-react";

import { TrustLine } from "@/components/brand/TrustLine";
import { VerificationBadge } from "@/components/orphans/VerificationBadge";
import { SIMILAR_READY_ID } from "@/components/orphans/similar-ready";
import { Button } from "@/components/ui/button";
import { useOverlayOpen } from "@/lib/overlay-open";
import { cn } from "@/lib/utils";

/**
 * The public sections of a child page, shared by the real page and the trial.
 * They take only public card fields as props and fetch nothing themselves: no
 * private photo, no location beyond the public place label. The verification
 * badge reads `public_verification` (level and month only).
 */
export function ChildPublicHeader({
  orphanId,
  name,
  code,
  badges,
  meta,
  className,
}: {
  orphanId: string;
  name: ReactNode;
  code?: ReactNode;
  badges?: ReactNode;
  meta: ReactNode[];
  className?: string;
}) {
  return (
    <div className={className}>
      {code && <p className="text-xs tabular-nums text-muted-foreground">{code}</p>}
      <div className={cn("flex flex-wrap items-center gap-3", code && "mt-2")}>
        <h1 className="text-h1 font-bold">{name}</h1>
        {badges}
      </div>
      <div className="mt-2">
        <VerificationBadge orphanId={orphanId} />
      </div>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
        {meta.filter(Boolean).map((m, i) => (
          <span key={i} className="inline-flex items-center gap-1">
            {m}
          </span>
        ))}
      </p>
    </div>
  );
}

/**
 * True once the form the bar leads to is on the screen (or above it): the bar has done its work, and
 * pressing it again would throw the reader back from the pay step to the first field.
 */
function useReached(href: string | null): boolean {
  const [reached, setReached] = useState(false);
  useEffect(() => {
    const form = href?.startsWith("#") ? document.getElementById(href.slice(1)) : null;
    if (!form || typeof IntersectionObserver === "undefined") return;
    // the last third is where the bar and the tabs sit: a form that only peeks there is not reached
    const io = new IntersectionObserver(
      ([entry]) => entry && setReached(entry.isIntersecting || entry.boundingClientRect.top < 0),
      { rootMargin: "0px 0px -34% 0px" },
    );
    io.observe(form);
    return () => io.disconnect();
  }, [href]);
  return reached;
}

/**
 * The sponsor call to action that stays at the bottom on phones. While the file
 * is under verification it offers the way to a ready child instead of a button
 * that would fail.
 */
export function SponsorCtaPanel({
  label,
  lead,
  verifying,
  verifyingText,
  pendingFile = false,
  similarLabel,
  hasSimilar,
  onSponsor,
  href = "#sponsor-form",
  className,
  subject,
}: {
  label: string;
  lead?: ReactNode;
  verifying: boolean;
  verifyingText: string;
  /** public_verification still says under_review, whether or not the file takes a sponsorship */
  pendingFile?: boolean;
  similarLabel: string;
  hasSimilar: boolean;
  onSponsor?: () => void;
  href?: string;
  className?: string;
  /** the child file the panel sits on, so a sample file carries no seal */
  subject?: string;
}) {
  // لا يطفو فوق ورقةٍ أو حوارٍ مفتوح (الدخول، ورقة الدعم)
  const overlay = useOverlayOpen();
  const reached = useReached(onSponsor ? null : href);
  if (overlay || reached) return null;
  return (
    <div
      className={cn(
        "border-border bg-background/95 z-40 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        {(verifying || lead) && (
          <div className="min-w-0 flex-1">
            {verifying ? (
              <p className="flex items-center gap-1.5 text-sm leading-6 font-semibold">
                <Clock className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                {verifyingText}
              </p>
            ) : (
              lead
            )}
          </div>
        )}
        {verifying ? (
          hasSimilar && (
            <Button asChild size="lg" variant="outline" className="h-11 min-h-11 shrink-0">
              <a href={`#${SIMILAR_READY_ID}`}>{similarLabel}</a>
            </Button>
          )
        ) : onSponsor ? (
          <Button
            type="button"
            size="lg"
            className="h-11 min-h-11 min-w-0 flex-1"
            onClick={onSponsor}
          >
            <span className="truncate">{label}</span>
          </Button>
        ) : (
          <Button asChild size="lg" className="h-11 min-h-11 min-w-0 flex-1">
            <a href={href} className="truncate">
              {label}
            </a>
          </Button>
        )}
      </div>
      {/* on mobile this bar is the primary act, so the trust cue rides with it */}
      {!verifying && (
        <TrustLine
          className="mt-2"
          pending={pendingFile}
          {...(subject !== undefined ? { subject } : {})}
        />
      )}
    </div>
  );
}
