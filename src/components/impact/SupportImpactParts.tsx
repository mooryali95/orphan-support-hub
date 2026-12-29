import { Check, FileText } from "lucide-react";
import type { CSSProperties } from "react";

import { displayCode, isDemoCode } from "@/lib/demo-label";
import { formatDate, formatMoneyPaid } from "@/lib/format";
import { defineCopy, pluralOf, useCopy, useLocale } from "@/lib/locale";
import { useInView } from "@/lib/motion/use-in-view";
import type { PledgeCard, SupportScope } from "@/lib/support-impact";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/impact/SupportImpactParts", {
  ar: {
    sample: "بيانات نموذجية",
    scopes: {
      orphan: "طفل",
      group: "مجموعة",
      region: "منطقة",
      country: "دولة",
      institution: "مؤسسة",
    } satisfies Record<SupportScope, string>,
    monthly: (amount: string) => `${amount} كل شهر`,
    once: (amount: string) => `${amount} دفعة واحدة`,
    on: (date: string) => `في ${date}`,
    refunded: (back: string, left: string) => `رُدّ منها ${back}، ويبقى ${left} دعماً`,
    since: (date: string) => `منذ ${date}`,
    justBegan: "بدأ للتوّ",
    months: pluralOf(
      {
        one: "شهرٌ واحد",
        two: "شهران",
        few: "{0} أشهر",
        many: "{0} شهراً",
        other: "{0} شهر",
      },
      0,
      "ar",
    ),
  },
  en: {
    sample: "Sample data",
    scopes: {
      orphan: "A child",
      group: "A group",
      region: "A region",
      country: "A country",
      institution: "An organization",
    } satisfies Record<SupportScope, string>,
    monthly: (amount: string) => `${amount} a month`,
    once: (amount: string) => `${amount}, one payment`,
    on: (date: string) => `on ${date}`,
    refunded: (back: string, left: string) => `${back} refunded, ${left} stays as support`,
    since: (date: string) => `Since ${date}`,
    justBegan: "Just begun",
    months: pluralOf({ one: "{0} month", other: "{0} months" }),
  },
});

/** the champagne «بيانات نموذجية» mark the trial puts on every figure it invents */
export function SampleBadge({ className }: { className?: string }) {
  const c = useCopy(COPY);
  return (
    <span
      className={cn(
        "rounded-full bg-bridge/10 px-3 py-1 text-caption font-bold text-bridge-ink",
        className,
      )}
    >
      {c.sample}
    </span>
  );
}

/**
 * رأس بطاقة التعهّد: لمن هو (الاسم ونطاقه ومكانه)، وكم كل شهر، ومنذ متى. والمدفوع مرّةً
 * يُقرأ «50 $ دفعة واحدة في 5 أكتوبر 2026»، لا شهرياً، وما رُدّ منه يُقال مع ما بقي. بلا صورةٍ ولا موضعٍ دقيق: الاسم
 * المعروض والدولة وحدهما.
 */
export function PledgeHead({ item }: { item: PledgeCard }) {
  const c = useCopy(COPY);
  const locale = useLocale();
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-title font-bold">{item.label}</span>
          <span className="rounded-full border border-bridge/60 px-2.5 py-0.5 text-caption font-bold text-bridge-ink">
            {c.scopes[item.scope]}
          </span>
        </p>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-small text-muted-foreground">
          {item.place && <span>{item.place}</span>}
          {item.code &&
            (isDemoCode(item.code) ? (
              <span>{displayCode(item.code, locale)}</span>
            ) : (
              <span dir="ltr" className="tabular-nums">
                {item.code}
              </span>
            ))}
        </p>
      </div>
      <p
        className="text-small leading-6 text-muted-foreground sm:text-end"
        {...(item.once ? { "data-once": "" } : {})}
      >
        <b className="block text-title tabular-nums text-foreground">
          {(item.once ? c.once : c.monthly)(
            formatMoneyPaid(item.amount, item.currency, locale),
          )}{" "}
        </b>
        {item.once ? (
          c.on(formatDate(item.at, locale, "long"))
        ) : (
          <>
            {c.since(formatDate(item.at, locale))} ·{" "}
            {item.months === 0 ? c.justBegan : c.months(item.months)}
          </>
        )}
        {item.refunded && (
          <span className="block" data-refunded="">
            {c.refunded(
              formatMoneyPaid(item.refunded, item.currency, locale),
              formatMoneyPaid(Math.max(item.amount - item.refunded, 0), item.currency, locale),
            )}
          </span>
        )}
      </p>
    </div>
  );
}

export type ChainStep = {
  label: string;
  done: boolean;
  current: boolean;
  /** short date the stage was recorded on, shown under a done stage («3 نوفمبر») */
  at?: { iso: string; text: string } | null;
  /** a document backs this stage (delivery proof) */
  doc?: boolean;
};

/**
 * سكّة محطّات: المنجزة عقدةٌ مملوءة بعلامة وتاريخها تحتها، والحالية باللون الأساسي وهالةٍ
 * ثابتة ونصٍّ عريض، والمستقبلية عقدةٌ مفرّغة وكلمة «مجدول». قائمةٌ مرتّبة تقرؤها القارئات، بلا نسبة.
 *
 * الحركة مرّةً واحدة ولما تحت الطيّة وحده (`step-chain` في motion.css): حين تدخل السكّة الشاشة
 * يُرسم خطّها محطّةً بعد محطّة. ما كان ظاهراً عند الفتح، ومن طلب تقليل الحركة، يرى الحالة الأخيرة.
 */
export function StepChain({
  steps,
  label,
  status,
}: {
  steps: ChainStep[];
  label: string;
  /** spoken state words and the future-stage word; omit to keep the bare chain */
  status?: { done: string; notYet: string; scheduled?: string };
}) {
  // starts as soon as the rail's first pixel enters: its nodes sit on its top edge
  const [ref, inView] = useInView<HTMLOListElement>({ margin: "0px" });
  return (
    <ol ref={ref} aria-label={label} data-inview={inView} className="step-chain flex items-start">
      {steps.map((s, n) => (
        <li
          key={s.label}
          className="relative min-w-0 flex-1"
          aria-current={s.current ? "step" : undefined}
          style={{ "--n": n } as CSSProperties}
        >
          {n > 0 && (
            <span
              aria-hidden="true"
              className={cn(
                "step-rail absolute end-1/2 top-3.5 -z-0 h-0.5 w-full -translate-y-1/2 rounded-full transition-colors duration-[var(--dur-3)] motion-reduce:transition-none",
                s.done ? "bg-primary" : s.current ? "bg-primary/35" : "bg-border",
              )}
            />
          )}
          <span
            aria-hidden="true"
            className={cn(
              "step-node relative z-10 mx-auto grid size-7 place-items-center rounded-full transition-colors duration-[var(--dur-3)] motion-reduce:transition-none",
              s.done
                ? "bg-primary text-primary-foreground"
                : s.current
                  ? "border-2 border-primary bg-card ring-4 ring-primary/15"
                  : "border border-border bg-card",
            )}
          >
            {s.done ? (
              <Check className="size-4" strokeWidth={2.5} />
            ) : (
              s.current && <span className="size-2 rounded-full bg-primary" />
            )}
          </span>
          <span
            className={cn(
              "mt-1.5 block break-words px-1 text-center text-caption hyphens-auto",
              s.done || s.current ? "font-bold text-foreground" : "text-muted-foreground",
              s.current && !s.done && "text-primary",
            )}
          >
            {s.label}
            {status && <span className="sr-only"> ({s.done ? status.done : status.notYet})</span>}
          </span>
          {s.done && s.at ? (
            <span className="flex items-center justify-center gap-1 px-1 text-caption text-muted-foreground tabular-nums">
              <time dateTime={s.at.iso}>
                <bdi>{s.at.text}</bdi>
              </time>
              {s.doc && <FileText className="size-3.5 shrink-0" aria-hidden="true" />}
            </span>
          ) : (
            !s.done &&
            !s.current &&
            status?.scheduled && (
              <span
                aria-hidden="true"
                className="block px-1 text-center text-caption text-muted-foreground"
              >
                {status.scheduled}
              </span>
            )
          )}
        </li>
      ))}
    </ol>
  );
}

/** رقمٌ كبير فوق وصفه، على شريطٍ مسطّر: كأرقام «سجلّ الأثر الموثّق». */
export function ImpactFigure({
  label,
  unit,
  value,
  strong,
  className,
}: {
  label: string;
  unit: string;
  value: string;
  strong?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 py-4", className)}>
      <dt className="text-caption font-bold text-muted-foreground">{label}</dt>
      <dd className="mt-1">
        <span
          className={cn(
            "block text-h2 font-bold tabular-nums leading-tight",
            strong ? "text-primary" : "text-foreground",
          )}
        >
          {value}
        </span>
        <span className="mt-0.5 block text-caption text-muted-foreground">{unit}</span>
      </dd>
    </div>
  );
}
