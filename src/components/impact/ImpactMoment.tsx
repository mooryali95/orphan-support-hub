import { useEffect, useRef, useState } from "react";

import { monthLabel, type ImpactMoment as Moment } from "@/lib/impact-evidence";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const COPY = defineCopy("components/impact/ImpactMoment", {
  ar: {
    eyebrow: "قُيّد في سجلّك",
    completedTitle: (child: string) => `اكتملت حاجة ${child} الشهرية`,
    completedText: "بحصّتك بلغت تغطية الحاجة الشهرية 100%، وأنت أحد كافليه.",
    deliveredTitle: "وصل أوّل تسليمٍ موثّق",
    deliveredText: (child: string, month: string) =>
      `${month}: سُلِّمت دفعتك لكفالة ${child} بمستند، وهو محفوظٌ في سجلّك أدناه.`,
    deliveredTitleSample: "وصل أوّل تسليمٍ (محاكاة)",
    deliveredTextSample: (child: string, month: string) =>
      `${month}: تسليم دفعتك لكفالة ${child} هنا محاكاة، ولم يُدفع شيء.`,
    begunTitle: (child: string) => `بدأ عطاؤك لكفالة ${child}`,
    begunText: "قُيّدت دفعتك الأولى. التالي: تحويلها إلى الجهة الميدانية، ثم مستند التسليم.",
  },
  en: {
    eyebrow: "Entered in your record",
    completedTitle: (child: string) => `${child}'s monthly need is complete`,
    completedText:
      "With your share, the monthly need is 100% covered, and you are among the sponsors.",
    deliveredTitle: "Your first documented delivery",
    deliveredText: (child: string, month: string) =>
      `${month}: your payment for ${child}'s sponsorship was delivered with a document, kept in your record below.`,
    deliveredTitleSample: "Your first delivery (simulated)",
    deliveredTextSample: (child: string, month: string) =>
      `${month}: the delivery of your payment for ${child}'s sponsorship is simulated here; nothing was paid.`,
    begunTitle: (child: string) => `Your giving for ${child}'s sponsorship has begun`,
    begunText:
      "Your first payment is recorded. Next: its transfer to the field organization, then the delivery record.",
  },
});

/**
 * «لحظة الأثر»: إقرارٌ رسميّ هادئ حين يقع شيءٌ حقيقي (اكتمال حاجة، أوّل تسليمٍ موثّق، أوّل
 * دفعة). سطرٌ واحد بظرفٍ يستقرّ ويُرسم — بلا قصاصات ولا تراكب. يُعرض ما استجدّ للتوّ،
 * وإلا فأثقل ما هو قائم؛ ومن طلب تقليل الحركة يراه ساكناً مكتملاً.
 */
export function ImpactMoment({
  moments,
  className,
  sample = false,
}: {
  moments: Moment[];
  className?: string;
  /** a trial record: no "documented" claim, the delivery is said to be simulated */
  sample?: boolean;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const keys = moments.map((m) => m.key).join(",");
  const seen = useRef<string[] | null>(null);
  const [fresh, setFresh] = useState<Moment["key"] | null>(null);
  useEffect(() => {
    const now = keys ? (keys.split(",") as Moment["key"][]) : [];
    // the first render shows the weightiest standing fact; afterwards, whatever is new
    const gained = seen.current ? now.find((k) => !seen.current!.includes(k)) : undefined;
    seen.current = now;
    setFresh((was) => gained ?? (was && now.includes(was) ? was : null));
  }, [keys]);
  const m = moments.find((x) => x.key === fresh) ?? moments[0];
  if (!m) return null;
  const [title, text] =
    m.key === "completed"
      ? [c.completedTitle(m.child), c.completedText]
      : m.key === "delivered"
        ? sample
          ? [c.deliveredTitleSample, c.deliveredTextSample(m.child, monthLabel(m.month, locale))]
          : [c.deliveredTitle, c.deliveredText(m.child, monthLabel(m.month, locale))]
        : [c.begunTitle(m.child), c.begunText];
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-4 rounded-2xl border border-bridge/50 bg-card px-5 py-4 shadow-soft sm:gap-5 sm:px-7 sm:py-5",
        className,
      )}
    >
      {/* keyed by the moment, so the envelope settles and draws once for each new one. A neutral
          envelope, never an open ring with a tick: it must not read as the verification seal */}
      <svg
        key={m.key}
        aria-hidden="true"
        viewBox="0 0 48 48"
        data-moment-mark="envelope"
        className="mo-settle size-12 shrink-0 text-primary"
      >
        <rect
          x="7"
          y="12"
          width="34"
          height="24"
          rx="4"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
        />
        <path
          d="M9 15l15 11 15-11"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          className="mo-draw"
          style={{ ["--mo-delay" as string]: "240ms" }}
        />
      </svg>
      <div key={`t-${m.key}`} className="mo-rise min-w-0">
        <p className="flex items-center gap-2 text-xs font-bold text-bridge-ink">
          <span aria-hidden="true" className="h-px w-6 bg-bridge" />
          {c.eyebrow}
        </p>
        <p className="mt-1 font-display text-xl font-bold leading-snug sm:text-2xl">{title}</p>
        <p className="mt-1 text-sm leading-7 text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}
