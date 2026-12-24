import { useQuery } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { useEffect, useRef } from "react";

import { JUST_RESUMED } from "@/components/sponsorship/giving-state";
import { useLedger } from "@/components/sponsorship/ledger-query";
import { formatDate, isolate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";

const COPY = defineCopy("components/sponsorship/JustResumed", {
  ar: {
    back: (name: string) => `عادت كفالة ${name} جارية.`,
    next: (date: string) => `الدفعة القادمة في ${date}.`,
  },
  en: {
    back: (name: string) => `Your sponsorship of ${name} is running again.`,
    next: (date: string) => `The next payment is on ${date}.`,
  },
});

/** ما صارت إليه كفالةٌ أعادها صاحبها للتوّ، مكان الصندوق الذي ضغط فيه. */
export function JustResumed({ id, name }: { id: string; name: string }) {
  const { data } = useQuery<string[]>({
    queryKey: JUST_RESUMED,
    queryFn: () => [],
    enabled: false,
    gcTime: Infinity,
  });
  return data?.includes(id) ? <Line id={id} name={name} /> : null;
}

function Line({ id, name }: { id: string; name: string }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const next = useLedger(id).data?.ledger?.sponsorship.next_charge_at;
  const ref = useRef<HTMLParagraphElement>(null);
  // زرّه زال من تحت إصبع القارئ: يُحمل إلى ما حلّ محلّه
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <p
      ref={ref}
      tabIndex={-1}
      role="status"
      data-just-resumed
      className="mb-3 flex items-start gap-2 rounded-2xl border border-bridge/40 bg-bridge/8 p-4 text-small leading-7 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CircleCheck className="mt-1 size-5 shrink-0 text-bridge-ink" aria-hidden="true" />
      <span>
        <strong>{c.back(isolate(name))}</strong>{" "}
        {next && new Date(next) > new Date() && c.next(formatDate(next, locale))}
      </span>
    </p>
  );
}
