import { useCountUp } from "@/lib/motion/use-count-up";
import { useInView } from "@/lib/motion/use-in-view";
import { useLocale } from "@/lib/locale";

/** الرقم كاملاً بلغة الواجهة (أرقامٌ هندية في العربية): نصٌّ واحد، لا عنصرٌ لكلّ خانة. */
export function formatCount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
    ...(locale.startsWith("ar") ? { numberingSystem: "arab" } : {}),
  }).format(value);
}

/**
 * رقمٌ يُعدّ حتى قيمته مرّةً واحدة حين يدخل الشاشة — 700ms بلا ارتداد. للأرقام الحقيقية وحدها.
 *
 * الخادم ومن بلا سكربت ومن طلب تقليل الحركة يرون القيمة النهائية؛ والرقم الظاهر عند فتح
 * الصفحة لا يُعدّ. العرض محجوزٌ بالـch من القيمة النهائية فلا يزيح ما حوله، والإطار
 * المتحرّك مخفيٌّ عن قارئ الشاشة الذي يقرأ القيمة النهائية وحدها.
 */
export function CountUp({ value }: { value: number }) {
  const locale = useLocale();
  const [ref, inView] = useInView<HTMLSpanElement>();
  const shown = useCountUp(value, { run: inView });
  const final = formatCount(value, locale);
  return (
    <bdi className="tabular-nums">
      <span
        ref={ref}
        aria-hidden="true"
        data-count-up
        className="inline-block text-end"
        style={{ minWidth: `${final.length}ch` }}
      >
        {formatCount(shown, locale)}
      </span>
      <span className="sr-only">{final}</span>
    </bdi>
  );
}
