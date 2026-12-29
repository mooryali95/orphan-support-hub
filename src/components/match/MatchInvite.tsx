import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { defineCopy, useCopy } from "@/lib/locale";
import { useInView } from "@/lib/motion/use-in-view";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/match/MatchInvite", {
  ar: {
    eyebrow: "لا تعرف من أين تبدأ؟",
    title: "ثلاثة أسئلة، ونرشّح لك طفلاً",
    text: "اختر البلد والعمر ونوع الدعم، فنعرض لك بطاقة طفلٍ واحد ينتظر كافلاً. والدليل كلّه يبقى مفتوحاً.",
    steps: ["البلد", "العمر", "نوع الدعم"],
    cta: "ابدأ الأسئلة",
  },
  en: {
    eyebrow: "Not sure where to start?",
    title: "Three questions, and we suggest a child",
    text: "Choose a country, an age and a kind of support, and we show you one child's card who is waiting for a sponsor. The whole directory stays open.",
    steps: ["Country", "Age", "Kind of support"],
    cta: "Start the questions",
  },
});

/**
 * دعوةٌ قصيرة إلى «ثلاثة أسئلة ترشّح طفلاً» (`/orphans/match`): سطرٌ وثلاث محطّات وزرّ واحد.
 * تُعرض في الصفحة الأولى وفوق الدليل، ولا تحمل بطاقة طفلٍ ولا رقماً.
 */
export function MatchInvite({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const c = useCopy(COPY);
  const [ref, inView] = useInView<HTMLDivElement>();
  return (
    <section
      aria-labelledby="match-invite"
      data-match-invite
      className={cn(!compact && "mx-auto max-w-6xl px-4 pt-12 pb-10 md:pt-14 md:pb-10", className)}
    >
      <div
        ref={ref}
        data-inview={inView}
        className="grid gap-6 rounded-3xl border border-border bg-card p-5 shadow-soft md:grid-cols-[1.2fr_0.8fr] md:items-center md:gap-10 md:p-8"
      >
        <div>
          <p className="eyebrow">{c.eyebrow}</p>
          <h2
            id="match-invite"
            className={cn("mt-2 font-bold text-balance", compact ? "text-h3" : "text-h2")}
          >
            {c.title}
          </h2>
          <p className="mt-2 max-w-xl text-base leading-8 text-pretty text-muted-foreground">
            {c.text}
          </p>
          <Link
            to="/orphans/match"
            className="group mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-bold text-primary-foreground outline-none transition-[background-color,scale] duration-200 hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.97] motion-reduce:transition-none"
          >
            {c.cta}
            <ArrowLeft
              className="size-4 transition-transform duration-200 group-hover:-translate-x-1 motion-reduce:transition-none ltr:-scale-x-100 ltr:group-hover:translate-x-1"
              aria-hidden="true"
            />
          </Link>
        </div>
        {/* المحطّات الثلاث على خطٍّ واحد: ما سيُسأل عنه، قبل أن يُسأل */}
        <ol className="relative grid grid-cols-3" aria-hidden="true">
          <span
            className="absolute h-px"
            style={{
              insetInline: "16.66%",
              top: "1.5rem",
              background: "var(--color-gold-line)",
            }}
          />
          {c.steps.map((s, i) => (
            <li
              key={s}
              className="mo-reveal relative flex flex-col items-center text-center"
              data-inview={inView}
              style={{ ["--i" as string]: i }}
            >
              <span className="grid size-12 place-items-center rounded-full border border-gold-line bg-card text-lg font-bold text-bridge-ink tabular-nums">
                {i + 1}
              </span>
              <span className="mt-2 text-sm font-semibold">{s}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
