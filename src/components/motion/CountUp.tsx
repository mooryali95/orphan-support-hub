import { useCountUp } from "@/lib/motion/use-count-up";
import { useInView } from "@/lib/motion/use-in-view";
import { useLocale } from "@/lib/locale";

/**
 * الرقم كاملاً بأرقامٍ لاتينية في كلّ لغة، كما يكتب `@/lib/format` المبالغ والتواريخ: نظامٌ
 * واحد في الصفحة كلّها. نصٌّ واحد، لا عنصرٌ لكلّ خانة.
 */
export function formatCount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale.startsWith("ar") ? "ar-u-nu-latn" : locale, {
    maximumFractionDigits: 0,
  }).format(value);
}

/**
 * رقمٌ يُعدّ حتى قيمته مرّةً واحدة حين يدخل الشاشة — 700ms بلا ارتداد. للأرقام الحقيقية وحدها.
 *
 * الخادم ومن بلا سكربت ومن طلب تقليل الحركة يرون القيمة النهائية؛ والرقم الظاهر عند فتح
 * الصفحة لا يُعدّ. العرض محجوزٌ بالـch من القيمة النهائية فلا يزيح ما حوله، والإطار
 * المتحرّك مخفيٌّ عن قارئ الشاشة الذي يقرأ القيمة النهائية وحدها.
 */
export function CountUp({
  value,
  fromStart = false,
}: {
  value: number;
  /** count once on load too: for a page's headline figures, which fade in as they count */
  fromStart?: boolean;
}) {
  const locale = useLocale();
  const [ref, inView] = useInView<HTMLSpanElement>();
  const shown = useCountUp(value, { run: inView, fromStart });
  const final = formatCount(value, locale);
  // at rest the number is one text, read once; only a running frame hides behind a final copy
  const moving = shown !== value;
  return (
    <bdi className="tabular-nums">
      <span
        ref={ref}
        {...(moving ? { "aria-hidden": true } : {})}
        data-count-up
        className="inline-block text-end"
        style={{ minWidth: `${final.length}ch` }}
      >
        {formatCount(shown, locale)}
      </span>
      {moving && <span className="sr-only">{final}</span>}
    </bdi>
  );
}
