import type { ReactNode } from "react";

import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/ui/state-chip", {
  ar: { sample: "محاكاة" },
  en: { sample: "Simulated" },
});

/**
 * شارة حالة بألوان المنتج. «sample» شارة البيانات النموذجية: إطارٌ منقّط بلون الجسر، فلا
 * يُظنّ رقمٌ محاكى نتيجةً. والسجلّ النموذجي لا يحمل ختم التحقق أبداً.
 */
export type ChipTone = "neutral" | "success" | "warning" | "danger" | "info" | "sample";

const TONE: Record<ChipTone, string> = {
  neutral: "border-border text-muted-foreground",
  success: "border-primary/40 bg-primary/10 text-primary",
  warning: "border-bridge/60 bg-bridge/10 text-bridge-ink",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
  info: "border-border bg-muted text-foreground",
  sample: "border-dashed border-bridge/60 text-bridge-ink",
};

export function StateChip({
  tone = "neutral",
  children,
  className,
}: {
  tone?: ChipTone;
  /** النصّ؛ يُترك لـ«sample» فيكتب «محاكاة» بلغة الواجهة */
  children?: ReactNode;
  className?: string;
}) {
  const c = useCopy(COPY);
  return (
    <span
      data-chip={tone}
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE[tone],
        className,
      )}
    >
      {children ?? (tone === "sample" ? c.sample : null)}
    </span>
  );
}
