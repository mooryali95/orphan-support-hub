import { countryName } from "@/lib/countries";
import { WAMY_PRESENCE } from "@/data/wamy-presence";
import type { PublicOffice } from "@/lib/organizations.functions";

const ARABIC = /[؀-ۿ]/;
/** السابقة الصريحة للمكتب التجريبي بالإنجليزية، كما «[تجريبي]» في السجلّ العربي. */
export const DEMO_PREFIX_EN = "[Sample]";

function countryEn(code: string): string {
  try {
    return countryName(code, "en");
  } catch {
    return code;
  }
}

function cityEn(code: string, city: string | null): string | null {
  if (!city) return null;
  if (!ARABIC.test(city)) return city;
  const presence = WAMY_PRESENCE.find((c) => c.code === code)?.presence;
  const p = presence && "city" in presence ? presence.city : null;
  return p && p.ar === city ? p.en : null;
}

/**
 * ما يُعرض من سجلّ المكتب بلغة الواجهة. السجلّ في القاعدة عربي، فبالإنجليزية تُترجم الدولة
 * والمدينة، ويبقى المكتب التجريبي موسوماً بسابقةٍ صريحة؛ واسم المكتب المعتمد يبقى كما سُجّل
 * ما لم يكن عربياً، فيُعرض اسماً عامّاً بالدولة.
 */
export function officeDisplay(o: PublicOffice, locale: string) {
  if (locale === "ar") return { name: o.name, country: o.country_name, city: o.city };
  const country = countryEn(o.country);
  const generic = `WAMY office, ${country}`;
  const name = o.demo ? `${DEMO_PREFIX_EN} ${generic}` : ARABIC.test(o.name) ? generic : o.name;
  return { name, country, city: cityEn(o.country, o.city) };
}
