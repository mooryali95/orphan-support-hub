import { countryName } from "@/lib/countries";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import type { DonorPledge } from "@/lib/workspaces.functions";

const COPY = defineCopy("components/donor/target-name", {
  ar: { regionIn: (country: string) => `منطقة في ${country}` },
  en: { regionIn: (country: string) => `A region in ${country}` },
});

/** رمز منطقة الخريطة (`LKA-1`) لا اسمها: لا يُعرض على الجهة كما هو. */
const REGION_CODE = /^[A-Z]{2,3}-[A-Z0-9]+$/;

/**
 * اسم هدف التعهّد كما يفهمه عضو الجهة: المنطقة المحفوظة برمزها تُقرأ «منطقة في سريلانكا»،
 * والدولة باسمها بلغة الواجهة (الخادم يعيد الاسم العربي وحده). `null`: بلا هدفٍ محدّد.
 */
export function useTargetName() {
  const c = useCopy(COPY);
  const locale = useLocale();
  return (p: Pick<DonorPledge, "target" | "target_type" | "country">): string | null => {
    if (p.target_type === "country" && p.country) return countryName(p.country, locale);
    if (p.target && p.country && REGION_CODE.test(p.target))
      return c.regionIn(countryName(p.country, locale));
    return p.target;
  };
}
