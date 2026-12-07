import { lazy, Suspense, useEffect, useState, type ComponentProps } from "react";

import type { WorldMap as WorldMapType } from "@/components/map/WorldMap";
import { cn } from "@/lib/utils";

const WorldMap = lazy(() =>
  import("@/components/map/WorldMap").then((m) => ({ default: m.WorldMap })),
);

type Props = ComponentProps<typeof WorldMapType> & {
  /** حمّل الآن (رابطٌ يحمل مكاناً، أو قفزٌ إلى الخريطة) بدل انتظار الاقتراب منها */
  eager?: boolean;
};

/**
 * الخريطة حين تقترب من الشاشة: صفحةٌ خريطتها تحت الطيّة لا تحمّل رسمها وبيانات الشبكة
 * في أوّل زيارة (ميزانية الصفحات، PERF-ALL). مكانها محجوزٌ بمقاسها نفسه فلا يقفز المحتوى،
 * ومن يصل إليها يجدها قبل أن يبلغها (هامش شاشةٍ كاملة).
 */
export function LazyWorldMap({ eager = false, ...props }: Props) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [near, setNear] = useState(eager);
  useEffect(() => {
    if (near) return;
    if (eager || !node || typeof IntersectionObserver === "undefined") {
      if (eager || typeof IntersectionObserver === "undefined") setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [node, near, eager]);
  const placeholder = (
    <div
      ref={setNode}
      aria-busy="true"
      data-map-deferred
      className={cn("bg-muted/40 relative w-full", props.className)}
    />
  );
  if (!near) return placeholder;
  return (
    <Suspense fallback={placeholder}>
      <WorldMap {...props} />
    </Suspense>
  );
}
