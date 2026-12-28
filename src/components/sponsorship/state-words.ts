import { formatDate } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import type { MySponsorship } from "@/lib/sponsorships.functions";

const COPY = defineCopy("components/sponsorship/state-words", {
  ar: {
    pending: "تنتظر الدفع لتبدأ",
    running: "جارية",
    pastDue: "لم يكتمل دفعها",
    ends: (date: string) => `تنتهي في ${date}، ولا يُخصم منك شيء بعدها`,
    // اشتراكٌ ثانٍ لم يتأكّد إلغاؤه (`second_live`): الجملة نفسها بلا الوعد
    endsOnly: (date: string) => `تنتهي في ${date}`,
    resumes: (date: string) => `موقوفة بطلبك حتى ${date}، ثم تُستأنف تلقائياً`,
    stopped: "أوقفنا خصمها الشهري، ولا شيء مطلوب منك",
    released: "خصمها متوقّف، ويمكنك متابعتها الآن",
    // رُبطت بعد مهلتها: قد يمنع مانعٌ متابعتها اليوم، فلا يُوعد بها هنا، وإلى متى في صفحتها
    late: "خصمها الشهري متوقّف",
    paused: "موقوفة الآن",
    once: "عطاءٌ لمرّة واحدة، وصلتنا دفعته",
    over: "انتهت",
  },
  en: {
    pending: "Waiting for payment to start",
    running: "Running",
    pastDue: "A payment did not go through",
    ends: (date: string) => `Ends on ${date}, and nothing is charged after that`,
    endsOnly: (date: string) => `Ends on ${date}`,
    resumes: (date: string) => `Paused at your request until ${date}, then resumes automatically`,
    stopped: "We stopped its monthly charge, and nothing is needed from you",
    released: "Its charge is stopped, and you can continue it now",
    late: "Its monthly charge is stopped",
    paused: "Paused now",
    once: "A one-time gift, received",
    over: "Ended",
  },
});

type Subject = Pick<
  MySponsorship,
  "status" | "type" | "cancel_effective_at" | "paused_until" | "second_live"
>;

/** كفالةٌ سُجّل إنهاؤها وما زال شهرها المدفوع جارياً. */
export const endingOn = (s: Pick<Subject, "status" | "cancel_effective_at">): string | null =>
  s.status === "active" || s.status === "paused" ? s.cancel_effective_at : null;

/** حال الكفالة بكلماتٍ يفهمها صاحبها، بلفظٍ واحد في «اليوم» و«أثري» وصفحتها. */
export function useStateWords(): (s: Subject, charge?: string) => string {
  const c = useCopy(COPY);
  const locale = useLocale();
  return (s, charge) => {
    const ends = endingOn(s);
    if (ends) return (s.second_live ? c.endsOnly : c.ends)(formatDate(ends, locale));
    if (s.status === "pending_payment") return c.pending;
    if (s.status === "active")
      return s.type === "one_time" ? c.once : charge === "past_due" ? c.pastDue : c.running;
    if (s.status !== "paused") return c.over;
    if (s.paused_until) return c.resumes(formatDate(s.paused_until, locale));
    // والثاني حيّ: خصمُه ما زال يجري، فلا يُقال إن خصمها توقّف
    if (s.second_live) return c.paused;
    return charge === "stopped" || charge === "released" || charge === "late"
      ? c[charge]
      : c.paused;
  };
}
