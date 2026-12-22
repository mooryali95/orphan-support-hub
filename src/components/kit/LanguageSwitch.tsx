import { lazy, Suspense } from "react";
import { Languages } from "lucide-react";

import { switchLocale, useAvailableLocales, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

// القائمة لا تلزم إلا بأكثر من لغتين: تُحمَّل حينها، ولا تدخل حزمة كلّ صفحة.
const LanguageMenu = lazy(() => import("./LanguageMenu"));

/** العلامة وحدها تحت `xl`، واسم اللغة يبقى لقارئ الشاشة وتلميحاً للفأرة. */
const ICON_ONLY = { button: "max-xl:justify-center max-xl:px-0", name: "max-xl:sr-only" };

const BASE =
  "inline-flex h-11 min-w-11 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground";

/**
 * زرّ اللغة. بلغتين: زرٌّ واحد باسم الأخرى بلغتها («English» / «العربية»)
 * فيعرفه من لا يقرأ الحالية. وبأكثر: قائمةٌ كل لغةٍ فيها باسمها بلغتها. `compact` لشريطٍ لا يتّسع
 * للاسم تحت `xl` (رأس الموقع).
 */
export function LanguageSwitch({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const locale = useLocale();
  const all = useAvailableLocales();

  if (all.length <= 2) {
    const next = all.find((l) => l.code !== locale) ?? all[0]!;
    return (
      <button
        type="button"
        onClick={() => switchLocale(next.code)}
        lang={next.code}
        title={compact ? next.name : undefined}
        className={cn(BASE, compact && ICON_ONLY.button, className)}
      >
        <Languages className="size-4" aria-hidden="true" />
        {compact ? <span className={ICON_ONLY.name}>{next.name}</span> : next.name}
      </button>
    );
  }

  const current = all.find((l) => l.code === locale) ?? all[0]!;
  return (
    <Suspense
      fallback={
        <span className={cn(BASE, compact && ICON_ONLY.button, className)} lang={current.code}>
          <Languages className="size-4" aria-hidden="true" />
          <span className={cn(compact && ICON_ONLY.name)}>{current.name}</span>
        </span>
      }
    >
      <LanguageMenu
        className={cn(compact && ICON_ONLY.button, className)}
        nameClassName={compact ? ICON_ONLY.name : undefined}
        base={BASE}
      />
    </Suspense>
  );
}
