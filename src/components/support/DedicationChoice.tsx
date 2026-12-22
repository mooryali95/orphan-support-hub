import { ChevronDown } from "lucide-react";
import { useId } from "react";

import { GIFT_RELATIONS, type GiftRelation } from "@/lib/gift-dedication";
import { defineCopy, useCopy } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/support/DedicationChoice", {
  ar: {
    legend: "عمّن هذا العطاء؟",
    folded: "عمّن هذا العطاء؟",
    optional: "(اختياري)",
    me: "عنّي",
    mother: "عن والدتي",
    father: "عن والدي",
    dear: "عن شخص عزيز",
    help: "يظهر لك وحدك، في إيصالك وفي «أثري». لا نرسله إلى أسرة الطفل ولا إلى المكتب.",
  },
  en: {
    legend: "On whose behalf is this gift?",
    // short enough to share one line with the answer on a phone
    folded: "On whose behalf?",
    optional: "(optional)",
    me: "From me",
    mother: "For my mother",
    father: "For my father",
    dear: "For someone dear",
    help: "Only you see it, on your receipt and in My impact. We never send it to the child's family or the office.",
  },
});

/**
 * «عمّن هذا العطاء؟»: سطرٌ هادئٌ مطويّ يقول الاختيار الحاليّ («عنّي» افتراضاً)، يفتح على أربعة
 * أزرار راديو أصلية بلا حقل اسم. اختياريٌّ تماماً: لا يمنع الدفع ولا يسبقه إلى العين.
 * المختار في حالة الصفحة وحدها، لا في شريط العنوان. يُحمَّل كسولاً عبر `DedicationSlot`.
 */
export default function DedicationChoice({
  value,
  onChange,
  open = false,
  className,
}: {
  value: GiftRelation | null;
  onChange: (relation: GiftRelation | null) => void;
  /** «أثري» يفتحه مباشرةً: من ضغط «أضف» يريد الأزرار لا سطراً آخر يُضغط */
  open?: boolean;
  className?: string;
}) {
  const t = useCopy(COPY);
  const id = useId();
  const choices: { relation: GiftRelation | null; label: string }[] = [
    { relation: null, label: t.me },
    ...GIFT_RELATIONS.map((relation) => ({ relation, label: t[relation] })),
  ];
  const chosen = value ? t[value] : t.me;
  const radios = (
    <fieldset aria-describedby={`${id}-help`} className="min-w-0">
      <legend className={open ? "text-small font-semibold" : "sr-only"}>
        {t.legend} {t.optional}
      </legend>
      <div className="grid grid-cols-2 gap-x-3">
        {choices.map(({ relation, label }) => (
          <label
            key={label}
            className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 text-small"
          >
            <input
              type="radio"
              name={`${id}-relation`}
              value={relation ?? "me"}
              checked={value === relation}
              onChange={() => onChange(relation)}
              className="size-4 shrink-0 accent-primary"
            />
            <span className="min-w-0">{label}</span>
          </label>
        ))}
      </div>
      <p id={`${id}-help`} className="mt-1 text-caption text-muted-foreground">
        {t.help}
      </p>
    </fieldset>
  );
  if (open)
    return (
      <div data-dedication-choice className={className}>
        {radios}
      </div>
    );
  return (
    <details
      data-dedication-choice
      className={cn("group rounded-xl border border-border", className)}
    >
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 rounded-xl px-3 py-1.5 text-small text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <span>
          {t.folded} {t.optional}
        </span>
        <span className="ms-auto inline-flex items-center gap-1.5">
          <span data-dedication-value className={cn(value && "font-semibold text-foreground")}>
            {chosen}
          </span>
          <ChevronDown
            className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden="true"
          />
        </span>
      </summary>
      <div className="px-3 pb-3">{radios}</div>
    </details>
  );
}
