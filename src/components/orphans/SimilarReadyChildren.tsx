import { Link } from "@tanstack/react-router";
import { type ReactNode, useId } from "react";
import { ShieldCheck } from "lucide-react";

import { CrossingProgress } from "@/components/brand/CrossingProgress";
import { Name } from "@/components/kit/Name";
import { Skeleton } from "@/components/ui/skeleton";
import { useDemo } from "@/lib/demo-mode";
import { trialRoute } from "@/lib/trial-gate";
import { formatMoney, fundingPercent } from "@/lib/format";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { SIMILAR_READY_ID, useSimilarReady } from "@/components/orphans/similar-ready";

const COPY = defineCopy("components/orphans/SimilarReadyChildren", {
  ar: {
    title: "أطفالٌ جاهزون للكفالة الآن",
    lead: "ملفّاتٌ تقبل كفالةً جديدة، باحتياجٍ قريبٍ من هذا الملف.",
    remaining: (amount: string) => `المتبقّي ${amount} شهرياً`,
    open: (name: string) => `اعرض ملف ${name}`,
  },
  en: {
    title: "Children ready for sponsorship now",
    lead: "Files that accept a new sponsorship, with a need close to this one.",
    remaining: (amount: string) => `${amount} still needed monthly`,
    open: (name: string) => `View ${name}'s file`,
  },
});

/**
 * تحت إشعار «قيد التحقق»: بدائل جاهزة لا طريقٌ مسدود. الاقتراح من القاعدة يستبعد
 * ما لا يقبل كفالةً جديدة (`golden_accepts_new_support`)، ويُعرض بالبطاقة العامّة وحدها (اسم، احتياج، فجوة).
 * يغيب القسم كلّه إن لم يُوجد بديل أو تعذّر الاقتراح.
 */
export function SimilarReadyChildren({
  orphanId,
  amount,
  lead,
  title,
  limit,
  empty,
  failed,
  focusOnly = false,
}: {
  orphanId: string;
  amount: number;
  /** عنوانٌ بدل «جاهزون الآن» (الصفحة الأولى) */
  title?: string;
  /** أقصى عددٍ يُعرض من الاقتراح */
  limit?: number;
  /** ما يُعرض حين لا بديل؛ بدونه يغيب القسم كلّه */
  empty?: ReactNode;
  /** ما يُعرض حين تعذّر الاقتراح؛ بدونه يغيب القسم كلّه */
  failed?: ReactNode;
  /** سطرٌ بدل «قريبٍ من هذا الملف» حين لا ملفّ (لوحةٌ بلا كفالات) */
  lead?: string;
  /** الواجهة الحقيقية: الدول الأساسية وحدها */
  focusOnly?: boolean;
}) {
  const c = useCopy(COPY);
  const locale = useLocale();
  const demo = useDemo();
  const { data, isPending, isError } = useSimilarReady(orphanId, amount, true, focusOnly);
  const titleId = useId();

  if (isPending) {
    return (
      <div className="space-y-2" aria-hidden="true">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>
    );
  }
  const list = (data?.suggestions ?? []).slice(0, limit ?? 3);
  const broken = isError || !!data?.error;
  const note = broken ? failed : empty;
  if (list.length === 0 && !note) return null;

  return (
    <section id={SIMILAR_READY_ID} aria-labelledby={titleId} className="scroll-mt-24">
      <h3 id={titleId} className="text-base font-bold text-balance">
        {title ?? c.title}
      </h3>
      <p className="mt-1 text-sm leading-7 text-pretty text-muted-foreground">{lead ?? c.lead}</p>
      {list.length === 0 ? (
        <div className="mt-3" data-ready-empty={broken ? "failed" : "none"}>
          {note}
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {list.map((o) => (
            <li key={o.id}>
              <Link
                // في التجربة يُفتح ملفّ طفل التجربة نفسه، لا مسار الدليل الحقيقي.
                {...(demo
                  ? { to: trialRoute(`/try/${encodeURIComponent(o.id)}`) }
                  : { to: "/orphans/$orphanId", params: { orphanId: o.id } })}
                aria-label={c.open(o.display_name)}
                className="block min-h-11 rounded-xl bg-card p-3 shadow-[0_0_0_1px_rgb(0_0_0/0.08)] transition-[box-shadow,transform] duration-150 hover:shadow-[0_0_0_1px_rgb(0_0_0/0.12),0_4px_12px_-4px_rgb(0_0_0/0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.99] dark:shadow-[0_0_0_1px_rgb(255_255_255/0.1)]"
              >
                <span className="flex items-center gap-2">
                  <ShieldCheck
                    className="size-4 shrink-0 text-shore-thrive"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <Name className="min-w-0 truncate font-semibold">{o.display_name}</Name>
                </span>
                <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                  {c.remaining(formatMoney(o.gap, o.currency, locale))}
                </span>
                <CrossingProgress
                  percent={fundingPercent(o.monthly_need, o.funded_monthly)}
                  className="mt-2"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
