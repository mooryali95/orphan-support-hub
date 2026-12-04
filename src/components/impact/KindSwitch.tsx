import { cn } from "@/lib/utils";

export type KindChip<K extends string> = {
  key: K;
  label: string;
  /** how many record rows are of this kind (for «all», every row) */
  count: number;
};

/**
 * مرشّح «سجلّ الأثر» بنوع العطاء: شرائح «الكل · كفالة · تأهيل · عيني» بأعدادها، أزرار تبديل
 * (`aria-pressed`) لا ألسنة، فالسجلّ قائمةٌ واحدة تضيق ولا لوحاتٌ تتبدّل. ترتيب DOM هو
 * الترتيب المرئي على كلّ عرض. لا يُرسم إلا حين يملك الداعم أكثر من نوع.
 */
export function KindSwitch<K extends string>({
  chips,
  value,
  onChange,
  label,
  controls,
  className,
}: {
  chips: ReadonlyArray<KindChip<K>>;
  value: K;
  onChange: (key: K) => void;
  /** the group's accessible name */
  label: string;
  /** the id of the record the chips narrow */
  controls?: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex flex-wrap gap-2", className)}
      data-kind-filter
    >
      {chips.map((t) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            aria-pressed={on}
            aria-controls={controls}
            data-kind={t.key}
            onClick={() => onChange(t.key)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-small font-semibold transition-[color,background-color,border-color] duration-[var(--dur-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
              on
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-secondary",
            )}
          >
            <span>{t.label}</span>
            <span className={cn("tabular-nums", on ? "font-bold" : "text-muted-foreground")}>
              {t.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
