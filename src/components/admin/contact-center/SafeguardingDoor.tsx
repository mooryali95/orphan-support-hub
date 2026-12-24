import { useQuery } from "@tanstack/react-query";

import { WorkDoor } from "@/components/admin/WorkDoor";
import { useDemo } from "@/lib/demo-mode";
import { officerWaiting } from "@/lib/contact-center/tickets";
import { amSafeguardingOfficer, listTickets } from "@/lib/contact-center/tickets.functions";
import { defineCopy, pluralOf, useCopy } from "@/lib/locale";

const COPY = defineCopy("components/admin/contact-center/SafeguardingDoor", {
  ar: {
    waiting: pluralOf(
      {
        one: "بلاغ حمايةٍ واحد ينتظرك",
        two: "بلاغا حمايةٍ ينتظرانك",
        few: "{0} بلاغات حمايةٍ تنتظرك",
        many: "{0} بلاغ حمايةٍ ينتظرك",
        other: "{0} بلاغ حمايةٍ ينتظرك",
      },
      0,
      "ar",
    ),
    where: "حماية الطفل",
  },
  en: {
    waiting: pluralOf({
      one: "{0} safeguarding report is waiting for you",
      other: "{0} safeguarding reports are waiting for you",
    }),
    where: "Safeguarding",
  },
});

/**
 * كم بلاغاً ينتظر مسؤول الحماية: لم يُجَب ولم يُصعَّد. القاعدة تردّ القائمة إلا عليه، فلا يعرف مديرٌ غيره
 * من غيابه أو حضوره شيئاً: لا يُسأل عنها أصلاً. `waiting`: لم يصل الجواب بعد، فما تحت الباب يُمسك
 * صفوفه كي لا يهبط الباب عليها والإصبع فوقها. وما تعثّر مرّةً لا يُمسك شيئاً.
 */
export function useSafeguardingWaiting(on: boolean): { count: number; waiting: boolean } {
  const demo = useDemo();
  const officer = useQuery({
    queryKey: ["cc-sg-officer"],
    queryFn: () => amSafeguardingOfficer(),
    enabled: on && !demo,
  });
  const isOfficer = officer.data?.ok === true && officer.data.data === true;
  const list = useQuery({
    queryKey: ["cc-tickets", "safeguarding"],
    queryFn: () => listTickets({ data: { view: "safeguarding" } }),
    enabled: on && isOfficer,
  });
  return {
    count: isOfficer && list.data?.ok ? officerWaiting(list.data.data) : 0,
    waiting: [officer, list].some((q) => q.isLoading && q.failureCount === 0),
  };
}

/** لمسؤول الحماية وحده في أوّل «اليوم»: بابٌ إلى بلاغٍ ينتظره، ولا شيء حين لا ينتظره بلاغ. */
export function SafeguardingDoor({ count, onOpen }: { count: number; onOpen: () => void }) {
  const c = useCopy(COPY);
  if (count === 0) return null;
  return <WorkDoor mark="safeguarding" title={c.waiting(count)} where={c.where} onOpen={onOpen} />;
}
