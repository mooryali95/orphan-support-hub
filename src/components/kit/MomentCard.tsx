import { useEffect, useState } from "react";

import { VerifiedSeal } from "@/components/brand/VerifiedSeal";
import { CelebrateMark } from "@/components/kit/Celebrate";
import { monthLabel } from "@/components/sponsorship/sponsor-format";
import { StateChip } from "@/components/ui/state-chip";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { presentMoment, type CelebrationMoment } from "@/lib/moments";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/kit/MomentCard", {
  ar: {
    first_sponsorship: (child: string) => `بدأت كفالتك لـ${child}`,
    firstText: "قُيّدت دفعتك الأولى في سجلّك. التالي تحويلها إلى المكتب الميداني ثم مستند التسليم.",
    monthly_letter: (child: string) => `وصلت رسالة هذا الشهر عن ${child}`,
    letterText: (month: string) =>
      `${month}: سُلّمت كفالة الشهر بمستندٍ موثّق، والرسالة جاهزة للقراءة والطباعة.`,
    letterTextSample: (month: string) =>
      `${month}: تسليم كفالة الشهر هنا محاكاة، والرسالة النموذجية جاهزة للقراءة والطباعة.`,
    anniversaryOne: (child: string) => `سنةٌ كاملة مع ${child}`,
    anniversaryMany: (child: string, years: number) => `${years} سنوات مع ${child}`,
    anniversaryText: "شكراً على وفائك. كشفك السنوي جاهز بكلّ شهرٍ وتسليمه.",
    sample: "محاكاة: لم يُدفع شيء",
  },
  en: {
    first_sponsorship: (child: string) => `Your sponsorship of ${child} has begun`,
    firstText:
      "Your first payment is in your record. Next: its transfer to the field office, then the delivery document.",
    monthly_letter: (child: string) => `This month's letter about ${child} has arrived`,
    letterText: (month: string) =>
      `${month}: this month's sponsorship was delivered with a document, and the letter is ready to read and print.`,
    letterTextSample: (month: string) =>
      `${month}: this month's delivery is simulated here, and the sample letter is ready to read and print.`,
    anniversaryOne: (child: string) => `A full year with ${child}`,
    anniversaryMany: (child: string, years: number) => `${years} years with ${child}`,
    anniversaryText:
      "Thank you for your constancy. Your annual statement is ready, month by month.",
    sample: "Simulated: nothing was paid",
  },
});

function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduce(mq.matches);
    const on = () => setReduce(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);
  return reduce;
}

/**
 * لحظة احتفاءٍ موحّدة للحظات الثلاث: بطاقةٌ هادئة، والحركة (المرّة الواحدة) لمن لم يطلب
 * تقليلها. على العيّنة شارة «محاكاة» ولا ختم أبداً.
 */
export function MomentCard({
  moment,
  sample = false,
  className,
}: {
  moment: CelebrationMoment;
  sample?: boolean;
  className?: string;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const p = presentMoment(moment.kind, { sample, reducedMotion: useReducedMotion() });
  const title =
    moment.kind === "anniversary"
      ? (moment.years ?? 1) === 1
        ? c.anniversaryOne(moment.child)
        : c.anniversaryMany(moment.child, moment.years ?? 1)
      : moment.kind === "first_sponsorship"
        ? c.first_sponsorship(moment.child)
        : c.monthly_letter(moment.child);
  const text =
    moment.kind === "anniversary"
      ? c.anniversaryText
      : moment.kind === "first_sponsorship"
        ? c.firstText
        : (sample ? c.letterTextSample : c.letterText)(monthLabel(moment.month, locale));
  return (
    <section
      role="status"
      data-moment={moment.kind}
      className={cn(
        "flex items-start gap-4 rounded-2xl border border-border bg-card p-5",
        className,
      )}
    >
      {p.animate ? (
        <CelebrateMark className="size-14 shrink-0" {...(p.grand ? { grand: true } : {})} />
      ) : (
        p.seal && <VerifiedSeal size="md" className="shrink-0" />
      )}
      <div className="min-w-0">
        {p.sampleChip && <StateChip tone="sample">{c.sample}</StateChip>}
        <h2 className="mt-1 flex items-center gap-2 font-serif text-xl font-bold text-primary text-balance">
          {p.animate && p.seal && <VerifiedSeal size="sm" />}
          {title}
        </h2>
        <p className="mt-1 text-sm leading-7 text-muted-foreground">{text}</p>
      </div>
    </section>
  );
}
