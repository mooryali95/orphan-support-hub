import { DirIcon } from "@/components/ui/dir-icon";

/**
 * بابٌ في أوّل الصفحة إلى عملٍ ينتظر القارئ وحده، قسمه في لسانٍ آخر أو أسفل صفحةٍ طويلة.
 * يغيب حين لا ينتظره شيء.
 */
export function WorkDoor({
  mark,
  title,
  where,
  onOpen,
}: {
  mark: "transfer" | "safeguarding";
  title: string;
  where: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      {...{ [`data-${mark}-door`]: true }}
      onClick={onOpen}
      className="flex min-h-11 w-full items-center justify-between gap-4 rounded-2xl border-2 border-primary/50 bg-primary/5 p-4 text-start transition-colors duration-(--duration-fast) hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="min-w-0">
        <span className="block text-body font-bold">{title}</span>
        <span className="block text-small leading-7 text-muted-foreground">{where}</span>
      </span>
      <DirIcon sense="forward" kind="arrow" aria-hidden="true" className="size-4 shrink-0" />
    </button>
  );
}
