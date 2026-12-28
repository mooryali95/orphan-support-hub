import { Link } from "@tanstack/react-router";
import { ChevronDown, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";

import { CountUp } from "@/components/motion/CountUp";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * رقمٌ في رأس اللوحة: قيمةٌ كبيرة وتسميةٌ تحتها. الرقم بلون الحبر دائماً، والحالة في نقطةٍ
 * صغيرة بجانبه (لا يُقرأ الأحمر إنذاراً). `value: null` معناه «لم يصل بعد» (هيكل) أو
 * «تعذّر» (شرطة) بحسب `waiting`، فلا يُعرض صفرٌ على أنه خبر.
 */
export type BandFigure = {
  label: string;
  value: string | null;
  waiting?: boolean | undefined;
  /** Tailwind background class of the state dot, e.g. `bg-destructive`. */
  dot?: string | undefined;
  /** the trial's word for a simulated figure, shown inside the figure itself */
  sample?: string | undefined;
  onClick?: (() => void) | undefined;
  to?: string | undefined;
};

const PLAIN_INTEGER = /^\d{1,9}$/;

/**
 * رأس اللوحة الموحّد لكلّ الأدوار: شريطٌ بلون الهوية يحمل الدور والعنوان، ثم ثلاثة أرقامٍ أو
 * أربعة تجيب «ما حالي الآن؟» قبل أيّ قائمة. الوصف يبقى كاملاً: ظاهرٌ على الشاشات الواسعة،
 * ومطويٌّ يُفتح عند الطلب على الهاتف، فلا يدفع أوّل معلومةٍ تحت الطيّ.
 *
 * بلا زخرفة: لونٌ واحد وخيطٌ ذهبيّ. الحركة دخولٌ واحد متتابع وعدٌّ للأرقام مرّةً واحدة
 * (درجة «واضحة» في motion.css)، وتقليل الحركة يرى الحالة النهائية.
 */
export function RoleBand({
  eyebrow,
  title,
  lead,
  aboutLabel,
  icon,
  figures,
  figuresLabel,
  className,
}: {
  eyebrow?: string | undefined;
  title: string;
  lead?: string | undefined;
  /** the phone's disclosure label for `lead` */
  aboutLabel?: string | undefined;
  icon?: ReactNode | undefined;
  figures?: readonly BandFigure[] | undefined;
  figuresLabel?: string | undefined;
  className?: string | undefined;
}) {
  const n = figures?.length ?? 0;
  return (
    <div
      data-role-band=""
      className={cn(
        "role-band reveal text-ivory relative overflow-hidden rounded-3xl px-5 py-5 sm:px-8 sm:py-7",
        className,
      )}
    >
      <div className="flex items-start gap-3 sm:gap-4">
        {icon && (
          <span
            aria-hidden="true"
            className="bg-ivory/10 text-gold-soft ring-gold/40 grid size-11 shrink-0 place-items-center rounded-2xl ring-1 sm:size-12 [&_svg]:size-5 sm:[&_svg]:size-6"
          >
            {icon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="text-gold-soft text-caption font-semibold">{eyebrow}</p>}
          <h1 className="text-h1 font-bold text-balance">{title}</h1>
          {lead && (
            <>
              <p className="text-ivory/85 mt-1 hidden max-w-2xl text-base leading-8 text-pretty sm:block">
                {lead}
              </p>
              <details className="group sm:hidden">
                <summary className="text-ivory/85 focus-visible:outline-gold-soft inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg text-sm focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
                  <ChevronDown
                    className="size-4 shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                  {aboutLabel}
                </summary>
                <p className="text-ivory/85 pb-1 text-sm leading-7 text-pretty">{lead}</p>
              </details>
            </>
          )}
        </div>
      </div>

      {n > 0 && (
        <ul
          aria-label={figuresLabel}
          className={cn(
            "border-gold/30 mt-4 grid gap-2 border-t pt-4 sm:mt-5 sm:gap-3 sm:pt-5",
            n === 3 ? "grid-cols-3" : "grid-cols-2",
            n >= 4 && "lg:grid-cols-4",
          )}
        >
          {figures!.map((f, i) => (
            <li
              key={f.label}
              className="reveal"
              style={{ animationDelay: `${Math.min(i, 5) * 110 + 120}ms` }}
            >
              <Figure f={f} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const CELL =
  "relative flex h-full min-h-16 w-full flex-col rounded-2xl px-3 py-2 text-start sm:min-h-20 sm:p-4";
const LIVE =
  "bg-ivory/[0.07] ring-ivory/15 hover:bg-ivory/[0.13] focus-visible:outline-gold-soft ring-1 transition-[background-color,scale] focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.98]";

function Figure({ f }: { f: BandFigure }) {
  const body = (
    <>
      {f.sample && (
        <span
          data-figure-sample
          className="bg-gold-soft/15 text-gold-soft mb-1 inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-caption font-bold"
        >
          <FlaskConical className="size-3" aria-hidden="true" />
          {f.sample}
        </span>
      )}
      {f.value === null ? (
        f.waiting ? (
          <Skeleton className="bg-ivory/15 h-9 w-14" aria-hidden="true" />
        ) : (
          <span className="text-ivory/70 text-h2 font-bold">—</span>
        )
      ) : (
        <span className="text-ivory text-h2 inline-flex items-center gap-2 font-bold tabular-nums">
          {f.dot && (
            <span
              data-figure-dot
              className={cn("ring-ivory/60 size-2.5 shrink-0 rounded-full ring-2", f.dot)}
              aria-hidden="true"
            />
          )}
          {PLAIN_INTEGER.test(f.value) ? (
            <CountUp value={Number(f.value)} fromStart />
          ) : (
            <bdi dir="ltr">{f.value}</bdi>
          )}
        </span>
      )}
      <span className="text-ivory/85 mt-0.5 text-small text-pretty">{f.label}</span>
    </>
  );
  if (f.to)
    return (
      <Link to={f.to as "/"} className={cn(CELL, LIVE)}>
        {body}
      </Link>
    );
  if (f.onClick)
    return (
      <button type="button" onClick={f.onClick} className={cn(CELL, LIVE)}>
        {body}
      </button>
    );
  return <div className={cn(CELL, "bg-ivory/[0.05]")}>{body}</div>;
}
