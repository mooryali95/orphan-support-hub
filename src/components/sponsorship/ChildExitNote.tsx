import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { defineCopy, useCopy } from "@/lib/locale";
import { getChildExitReason, type MySponsorship } from "@/lib/sponsorships.functions";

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
 * ومن لها اشتراكٌ ثانٍ لم يتأكّد إلغاؤه لا يُقال له إنه لن يُخصم شيء.
 */
export function ChildExitNote({ s }: { s: Pick<MySponsorship, "id" | "second_live"> }) {
  const c = useCopy(EXIT_COPY);
  const read = useServerFn(getChildExitReason);
  const { data } = useQuery({
    queryKey: ["child-exit-reason", s.id],
    queryFn: () => read({ data: { sponsorshipId: s.id } }),
  });
  return (
    <section
      className="rounded-2xl border border-border bg-card p-4 text-sm leading-7"
      aria-labelledby="child-exit-h"
    >
      <h2 id="child-exit-h" className="font-semibold">
        {c.title}
      </h2>
      <p className="mt-1 empty:hidden">
        {data?.reason && <>{c.reasons[data.reason] ?? c.reasons["other"]} </>}
        {!s.second_live && c.charge}
      </p>
    </section>
  );
}
