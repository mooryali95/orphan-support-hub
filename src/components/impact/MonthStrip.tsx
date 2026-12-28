import type { EvidenceMonth } from "@/lib/impact-evidence";
import { cn } from "@/lib/utils";

/**
 * السنة في سطر: خانةٌ لكلّ شهرٍ حلّ، الأقدم أولاً. المملوءة شهرٌ وصل بمستند، والنصف شهرٌ دُفع ولم
 * يُوثَّق وصوله بعد، والمحدَّدة بلون الجسر شهرٌ فيه ما يحتاج نظراً، والفارغة شهرٌ بلا دفعة. لا مبلغ
 * ولا نسبة، ولا يفرّق بين «دُفع» و«حُوِّل» (ما لا يُقال عن التحويل لا يُرسم). الصورة كلّها عنصرٌ واحد
 * يقرؤه القارئ بجملته، والعدد مكتوبٌ بجانبها لمن لا يرى اللون.
 */
export function MonthStrip({
  months,
  label,
  className,
}: {
  months: readonly EvidenceMonth[];
  /** the sentence beside the strip, also its spoken name («وصل بمستند: 9 من 12») */
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}
      data-month-strip
    >
      <span
        role="img"
        aria-label={label}
        className="flex min-w-0 flex-1 basis-40 items-center gap-1"
      >
        {months.map((m) => (
          <span
            key={m.id}
            data-month={m.month}
            className={cn(
              "h-2 min-w-1.5 max-w-7 flex-1 rounded-full",
              m.issue && !m.refunded
                ? "border-2 border-bridge bg-transparent"
                : m.reached === 3
                  ? "bg-primary"
                  : m.reached > 0 && !m.refunded
                    ? "bg-primary/35"
                    : "border border-border bg-transparent",
            )}
          />
        ))}
      </span>
      <span aria-hidden="true" className="text-caption text-muted-foreground tabular-nums">
        {label}
      </span>
    </span>
  );
}
