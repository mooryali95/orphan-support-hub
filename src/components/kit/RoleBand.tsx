import { Link } from "@tanstack/react-router";
import { ChevronDown, FlaskConical, Info } from "lucide-react";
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
        "role-band reveal text-ivory relative overflow-hidden rounded-3xl px-4 py-4 sm:px-8 sm:py-7",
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
        <div className={cn("min-w-0 flex-1", lead && "pe-9 sm:pe-0")}>
          {eyebrow && <p className="text-gold-soft text-caption font-semibold">{eyebrow}</p>}
          <h1 className="text-h1 font-bold text-balance">{title}</h1>
          {lead && (
            <>
              <p className="text-ivory/85 mt-1 hidden max-w-2xl text-base leading-8 text-pretty sm:block">
                {lead}
              </p>
              {/* على الهاتف: التعريف خلف زرٍّ صغير في ركن الرأس، فلا يأخذ سطراً فوق الأرقام */}
              <details className="group sm:hidden">
                <summary
                  title={aboutLabel}
                  className="text-ivory/85 focus-visible:outline-gold-soft absolute end-2 top-2 grid size-11 cursor-pointer list-none place-items-center rounded-full focus-visible:outline-2 [&::-webkit-details-marker]:hidden"
                >
                  <Info className="size-5 group-open:hidden" aria-hidden="true" />
                  <ChevronDown
                    className="hidden size-5 rotate-180 group-open:block"
                    aria-hidden="true"
                  />
                  <span className="sr-only">{aboutLabel}</span>
                </summary>
                <p className="text-ivory/85 pt-1 text-sm leading-7 text-pretty">{lead}</p>
              </details>
            </>
          )}
        </div>
      </div>

      {n > 0 && (
        <ul
          aria-label={figuresLabel}
          className={cn(
            "border-gold/30 mt-3 grid gap-2 border-t pt-3 sm:mt-5 sm:gap-3 sm:pt-5",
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
  "relative flex h-full min-h-16 w-full flex-col rounded-2xl px-2.5 py-2 text-start sm:min-h-20 sm:p-4";
const LIVE =
  "bg-ivory/[0.07] ring-ivory/15 hover:bg-ivory/[0.13] focus-visible:outline-gold-soft ring-1 transition-[background-color,scale] focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.98]";

function Figure({ f }: { f: BandFigure }) {
  const text = f.value !== null && /\p{L}/u.test(f.value);
  const body = (
    <>
      {/* سطر الرقم بارتفاعٍ ثابت: الهيكل والرقم والشرطة في المكان نفسه، فلا يتحرّك ما تحت الرأس حين
          يصل رقمٌ متأخر. وشارة «محاكاة» في السطر نفسه، وتنزل سطراً إن ضاقت الخانة (التجربة وحدها) فلا تخرج منها. */}
      <span className="flex min-h-9 flex-wrap items-center justify-between gap-x-1 gap-y-0.5">
        {f.value === null ? (
          f.waiting ? (
            <Skeleton className="bg-ivory/15 h-7 w-14" aria-hidden="true" />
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
              // نصٌّ لا رقم («29 ديسمبر»): سطرٌ واحد بحجمٍ أصغر على الهاتف، فلا يلتفّ فوق تسميته.
              // ومع شارة «محاكاة» أصغر درجةً: يسعهما السطر على 360 أيّاً كان التاريخ، فلا يتغيّر
              // ارتفاع الرأس من يومٍ إلى يوم.
              <bdi
                className={cn(
                  text && "whitespace-nowrap sm:text-h2",
                  text && (f.sample ? "text-small" : "text-body"),
                )}
              >
                {f.value}
              </bdi>
            )}
          </span>
        )}
        {f.sample && (
          <span
            data-figure-sample
            className={cn(
              "bg-gold-soft/15 text-gold-soft inline-flex shrink-0 items-center gap-1 rounded-full py-0.5 text-caption font-bold sm:px-2",
              text ? "px-1" : "px-1.5",
            )}
          >
            <FlaskConical className="hidden size-3 sm:block" aria-hidden="true" />
            {f.sample}
          </span>
        )}
      </span>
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
