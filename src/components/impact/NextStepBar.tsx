import { useId, useState, type ReactNode } from "react";

import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/impact/NextStepBar", {
  ar: { title: "خطوتك التالية", tools: "وفي متناولك أيضًا" },
  en: { title: "Your next step", tools: "Also within reach" },
});

export type NextStepTool = { id: string; label: string; panel: ReactNode };

/**
 * the one bar that closes «أثري»: the next step first (`children`), then the page's secondary
 * tools as plain links on the same bar. A tool opens its panel in place, one at a time, so the
 * page ends on a single action and not on a stack of «المزيد» folds.
 */
export function NextStepBar({
  children,
  tools,
  className,
}: {
  children: ReactNode;
  tools: readonly NextStepTool[];
  className?: string;
}) {
  const c = useCopy(COPY);
  const base = useId();
  const [open, setOpen] = useState<string | null>(null);
  const current = tools.find((t) => t.id === open);

  return (
    <section
      aria-labelledby={`${base}-t`}
      className={cn("reveal rounded-2xl border border-border bg-card p-4 sm:p-6", className)}
      data-next-step
    >
      <h2 id={`${base}-t`} className="text-h2 font-bold">
        {c.title}
      </h2>
      <div className="mt-4">{children}</div>
      {tools.length > 0 && (
        <nav aria-label={c.tools} className="mt-6 border-t border-border pt-3">
          <ul className="flex flex-wrap gap-x-2 gap-y-1">
            {tools.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  aria-expanded={open === t.id}
                  aria-controls={`${base}-p`}
                  onClick={() => setOpen((v) => (v === t.id ? null : t.id))}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-lg px-2 text-small font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring",
                    open === t.id ? "text-foreground underline" : "text-primary",
                  )}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div id={`${base}-p`} className="empty:hidden">
        {current && <div className="mt-4">{current.panel}</div>}
      </div>
    </section>
  );
}
