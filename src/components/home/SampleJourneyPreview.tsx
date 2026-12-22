import { displayCode } from "@/lib/demo-label";
import { demoChildren } from "@/lib/demo-network";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/home/SampleJourneyPreview", {
  ar: {
    chip: "عيّنة للتوضيح",
    title: "رحلة كفالةٍ كما ستراها",
    steps: [
      ["توثيق الملف", "مكتبٌ للندوة يوثّق الملف والإدارة تعتمده"],
      ["كفالةٌ شهرية", "تُصرف على حاجات الطفل المعلنة"],
      ["مستند التسليم", "كلّ تسليمٍ يُسجَّل بمستندٍ تحفظه الإدارة"],
    ],
    note: "بياناتٌ تجريبية غير قابلة للدفع، وليست طفلاً حقيقياً.",
  },
  en: {
    chip: "Sample for illustration",
    title: "A sponsorship journey as you will see it",
    steps: [
      ["File documented", "A WAMY office documents it and the administration approves"],
      ["Monthly sponsorship", "Spent on the child's stated needs"],
      ["Delivery document", "Each delivery is recorded with a document the administration keeps"],
    ],
    note: "Sample data, not payable, and not a real child.",
  },
});

/** Hero preview of the sponsorship journey, built only from the shared demo module and always marked as a sample and never sealed. */
export function SampleJourneyPreview({ className }: { className?: string }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const child = demoChildren({ limit: 1 }).rows[0];
  return (
    <figure
      data-home-sample-preview
      className={cn(
        "rounded-[1.75rem] border border-border bg-card p-5 text-start shadow-soft",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span
          data-sample-chip
          className="rounded-full border border-dashed border-border px-2.5 py-0.5 text-xs font-semibold text-muted-foreground"
        >
          {c.chip}
        </span>
        {child && (
          <span className="text-xs text-muted-foreground tabular-nums">
            <bdi dir="auto" data-demo-code="">
              {displayCode(child.id, locale)}
            </bdi>
          </span>
        )}
      </div>
      <figcaption className="mt-3 text-base font-bold">{c.title}</figcaption>
      <ol className="mt-3 space-y-2.5">
        {c.steps.map(([h, d], i) => (
          <li key={h} className="flex gap-3">
            <span className="numeral grid size-7 shrink-0 place-items-center rounded-full bg-muted text-sm text-primary">
              {i + 1}
            </span>
            <span>
              <span className="block text-sm font-semibold">{h}</span>
              <span className="block text-xs leading-5 text-muted-foreground">{d}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">{c.note}</p>
    </figure>
  );
}
