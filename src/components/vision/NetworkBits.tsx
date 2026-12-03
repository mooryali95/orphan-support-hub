import { Radio } from "lucide-react";

import { useNum } from "@/components/vision/VisionKit";
import type { OperatingLink } from "@/lib/vision-links.functions";
import { cn } from "@/lib/utils";
import type { NetworkCopy } from "@/routes/vision.network";

export function ModeBadge({
  c,
  link,
  sandbox,
}: {
  c: NetworkCopy;
  link?: OperatingLink | undefined;
  sandbox?: boolean;
}) {
  if (link)
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-gold px-2.5 py-1 text-caption font-bold text-wine-deep">
        <Radio className="size-3" aria-hidden="true" />
        {c.live}
      </span>
    );
  return (
    <span className="shrink-0 rounded-full bg-gold-soft px-2.5 py-1 text-caption font-semibold text-wine-ink">
      {sandbox ? c.sandbox : c.virtual}
    </span>
  );
}

export function Fig({ v, k, dark }: { v: number; k: string; dark?: boolean }) {
  const num = useNum();
  return (
    <div className={cn("rounded-xl px-2 py-2", dark ? "bg-white/10" : "bg-wine/[0.04]")}>
      <dd className={cn("font-serif text-xl tabular-nums", dark ? "text-gold" : "text-primary")}>
        {num(v)}
      </dd>
      <dt className={cn("text-caption", dark ? "text-ivory/70" : "text-muted-foreground")}>{k}</dt>
    </div>
  );
}
