import { Lock, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/ui/panel-state", {
  ar: {
    loading: "جارٍ التحميل",
    failed: "تعذّرت قراءة هذه اللوحة. الرقم غائب لا صفر.",
    retry: "أعد المحاولة",
    denied: "هذه اللوحة ليست ضمن صلاحيتك.",
    deniedNext: "اطلب الصلاحية من مشرف دولتك أو من إدارة المنصّة.",
  },
  en: {
    loading: "Loading",
    failed: "This panel could not be read. The figure is missing, not zero.",
    retry: "Try again",
    denied: "This panel is outside your access.",
    deniedNext: "Ask your country supervisor or the platform admins for access.",
  },
});

export type PanelShape = "rows" | "cards" | "block";

/** هيكلٌ بشكل اللوحة نفسها، فلا تقفز الصفحة حين تصل البيانات. */
export function PanelSkeleton({
  shape = "rows",
  count = 3,
  className,
}: {
  shape?: PanelShape | undefined;
  count?: number | undefined;
  className?: string;
}) {
  const t = useCopy(COPY);
  return (
    <div
      role="status"
      aria-label={t.loading}
      data-panel-state="loading"
      className={cn(
        shape === "cards" ? "grid gap-3 sm:grid-cols-2" : "space-y-2",
        shape === "block" && "rounded-3xl border border-border p-5",
        className,
      )}
    >
      {Array.from({ length: shape === "block" ? 1 : count }, (_, i) => (
        <Skeleton
          key={i}
          className={cn(
            "rounded-2xl",
            shape === "rows" && "h-row",
            shape === "cards" && "h-32",
            shape === "block" && "h-48",
          )}
        />
      ))}
    </div>
  );
}

/** الفراغ: إطارٌ منقّط بلا علامة، وسطرٌ يقول الخطوة التالية. */
export function PanelEmpty({ title, text }: { title: string; text?: string | undefined }) {
  return (
    <div
      data-panel-state="empty"
      className="rounded-2xl border border-dashed border-border px-4 py-8 text-center"
    >
      <p className="text-sm font-bold">{title}</p>
      {text && (
        <p className="mx-auto mt-1 max-w-sm text-sm leading-7 text-muted-foreground">{text}</p>
      )}
    </div>
  );
}

/**
 * تعذّرت القراءة، وهو غير الفراغ: إطارٌ متّصل وعلامة تنبيه وزرّ إعادة. من يرى اللوحة يعرف
 * أنّ الرقم غائبٌ لا صفر.
 */
export function PanelFailed({
  title,
  text,
  retry,
  onRetry,
}: {
  title: string;
  text?: string | undefined;
  retry?: string | undefined;
  onRetry?: (() => void) | undefined;
}) {
  return (
    <div
      role="alert"
      data-panel-state="error"
      className="ov-failed flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl p-4"
    >
      <TriangleAlert
        aria-hidden="true"
        className="size-5 shrink-0 text-destructive"
        strokeWidth={1.5}
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{title}</p>
        {text && <p className="text-sm leading-7 text-muted-foreground">{text}</p>}
      </div>
      {retry && onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="ov-noprint">
          {retry}
        </Button>
      )}
    </div>
  );
}

/** خارج الصلاحية: قفلٌ وسطرٌ يقول من يمنحها، ولا يكشف شيئاً عمّا وراءه. */
export function PanelDenied({ title, text }: { title?: string; text?: string }) {
  const t = useCopy(COPY);
  return (
    <div
      role="note"
      data-panel-state="denied"
      className="flex items-start gap-3 rounded-2xl border border-border bg-muted/40 p-4"
    >
      <Lock aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={1.5} />
      <div className="min-w-0">
        <p className="text-sm font-bold">{title ?? t.denied}</p>
        <p className="text-sm leading-7 text-muted-foreground">{text ?? t.deniedNext}</p>
      </div>
    </div>
  );
}

/** حالات اللوحة الأربع في موضعٍ واحد، بهذا الترتيب: تحميلٌ ثم منعٌ ثم تعذّرٌ ثم فراغ، وإلا فالمحتوى. */
export function PanelState({
  pending,
  denied,
  failed,
  empty,
  onRetry,
  emptyTitle,
  emptyNext,
  shape,
  count,
  children,
}: {
  pending: boolean;
  denied?: boolean;
  failed?: boolean;
  empty?: boolean;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyNext?: string;
  shape?: PanelShape;
  count?: number;
  children: ReactNode;
}) {
  const t = useCopy(COPY);
  if (pending) return <PanelSkeleton shape={shape} count={count} />;
  if (denied) return <PanelDenied />;
  if (failed) return <PanelFailed title={t.failed} retry={t.retry} onRetry={onRetry} />;
  if (empty && emptyTitle) return <PanelEmpty title={emptyTitle} text={emptyNext} />;
  return <>{children}</>;
}
