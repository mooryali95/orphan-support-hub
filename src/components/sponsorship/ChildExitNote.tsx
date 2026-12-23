import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { defineCopy, useCopy } from "@/lib/locale";
import { getChildExitReason } from "@/lib/sponsorships.functions";

export const EXIT_COPY = defineCopy("components/sponsorship/ChildExitNote", {
  ar: {
    title: "انتهت هذه الكفالة",
    charge: "لن يُخصم منك شيء بعدها.",
    reasons: {
      graduated: "السبب: إتمام المرحلة والتخرّج من البرنامج.",
      aged_out: "السبب: بلوغ السنّ التي ينتهي عندها البرنامج.",
      returned_to_family: "السبب: العودة إلى رعاية الأسرة.",
      transferred: "السبب: الانتقال إلى رعاية جهةٍ أخرى.",
      deceased: "ببالغ الحزن ننقل إليك خبر الوفاة. إنّا لله وإنّا إليه راجعون.",
      other: "انتهت رعاية الطفل في البرنامج.",
    } as Record<string, string>,
  },
  en: {
    title: "This sponsorship has ended",
    charge: "You will not be charged again.",
    reasons: {
      graduated: "The child completed their stage and graduated from the program.",
      aged_out: "The child reached the age at which the program ends.",
      returned_to_family: "The child returned to their family's care.",
      transferred: "The child moved to another organization's care.",
      deceased: "With deep sorrow, the child has passed away.",
      other: "The child's care in the program has ended.",
    } as Record<string, string>,
  },
});

/**
 * سبب خروج الطفل على صفحة كفالته وحدها: الإشعار يقول إنها انتهت ويحيل إلى هنا،
 * فلا يصل خبرٌ كهذا في بريدٍ أو على شاشة هاتف. تعذّر القراءة يبقي النهاية بلا سبب.
 */
export function ChildExitNote({ sponsorshipId }: { sponsorshipId: string }) {
  const c = useCopy(EXIT_COPY);
  const read = useServerFn(getChildExitReason);
  const { data } = useQuery({
    queryKey: ["child-exit-reason", sponsorshipId],
    queryFn: () => read({ data: { sponsorshipId } }),
  });
  return (
    <section
      className="rounded-2xl border border-border bg-card p-4 text-sm leading-7"
      aria-labelledby="child-exit-h"
    >
      <h2 id="child-exit-h" className="font-semibold">
        {c.title}
      </h2>
      <p className="mt-1">
        {data?.reason && <>{c.reasons[data.reason] ?? c.reasons["other"]} </>}
        {c.charge}
      </p>
    </section>
  );
}
