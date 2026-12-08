import { useEffect, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * يرسم ما بداخله حين يقترب من الشاشة (هامش شاشةٍ كاملة)، كما تفعل `LazyWorldMap`: لوحةٌ تحت
 * الطيّة لا تحمّل قطعتها في أوّل زيارة (ميزانية الصفحات). مكانها محجوزٌ بـ`className` فلا يقفز
 * المحتوى، و`eager` يرسمه فوراً (رابطٌ أو زرٌّ يقفز إليه).
 */
export function NearView({
  children,
  eager = false,
  className,
}: {
  children: ReactNode;
  eager?: boolean;
  /** the reserved space before it draws (a min height) */
  className?: string;
}) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [near, setNear] = useState(eager);
  useEffect(() => {
    if (near) return;
    if (eager || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    if (!node) return;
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
  if (near) return <>{children}</>;
  return (
    <div ref={setNode} aria-busy="true" data-near-deferred className={cn("w-full", className)} />
  );
}
