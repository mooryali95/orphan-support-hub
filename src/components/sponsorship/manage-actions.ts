import { useLastDay } from "@/components/sponsorship/giving-state";
import { pausedOpenly } from "@/components/sponsorship/status-copy";
import type { MySponsorship } from "@/lib/sponsorships.functions";

type Offer = boolean | "card" | "ending" | "currency" | "lastDay";

/**
 * ما يُعرض لكفالة: `true` زرٌّ تقبله دالّته في القاعدة، والرمز سببٌ يُقال مكان الزرّ، و`false` لا ذِكر له. الجدول الذي
 * يُقاس به هنا وفي القاعدة: `supabase/tests/fixtures/manage-actions.json`.
 */
export function useSponsorshipActions(s: MySponsorship) {
  const lastDay = useLastDay(s.id, pausedOpenly(s));
  const open = s.status === "active" || s.status === "paused" || s.status === "pending_payment";
  const ending = s.cancel_effective_at ? "ending" : null;
  const shut = ending ?? (s.provider_subscription_id ? "card" : null);
  const fixed = s.credited ? "currency" : lastDay ? "lastDay" : null;
  return {
    pause: (s.status === "active" && (shut ?? true)) as Offer,
    // لمن أوقفها بنفسه وحده: ما أوقفناه نحن له زرّه في `ChargeStopNotice`، وما طُلب إنهاؤه لا يعود.
    resume: s.status === "paused" && Boolean(s.paused_until) && !ending,
    amount: (open && (shut ?? fixed ?? true)) as Offer,
    cancel: (open && (ending ?? true)) as Offer,
  };
}
