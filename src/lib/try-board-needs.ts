/**
 * الحاجات العينية العيّنة على «لوحة الانتظار» (المرحلة أ): في كلّ منطقةٍ من مناطق التجربة صنفٌ
 * واحد ينقص أو لا شيء (حقائب مدرسية، كسوة، أجهزة)، ببذرةٍ ثابتة من معرّف المنطقة. الرقم الكامل
 * يبقى في `missing`، ومساحة المربّع تقف عند `NEED_AREA_CAP` (`try-board`) كي لا تبتلع حاجةٌ واحدة اللوحة.
 * لا رابط إلى طفل.
 */
import { seedOf } from "@/lib/try-board";
import type { TryPlace } from "@/lib/try-places";

export const NEED_ITEMS = ["bags", "clothes", "devices"] as const;
export type NeedItem = (typeof NEED_ITEMS)[number];

export type BoardNeed = {
  id: string;
  co: string;
  region: string;
  item: NeedItem;
  /** units still missing (the full figure) */
  missing: number;
  /** units the office asked for in all */
  of: number;
};

export function boardNeeds(places: readonly Pick<TryPlace, "co" | "regions">[]) {
  const out: BoardNeed[] = [];
  for (const p of places) {
    for (const r of p.regions) {
      const h = seedOf(`need:${r.id}`);
      const pick = h % (NEED_ITEMS.length + 1);
      if (pick === NEED_ITEMS.length) continue;
      const item = NEED_ITEMS[pick]!;
      const of = 10 * (2 + ((h >>> 4) % 9));
      const missing = 1 + ((h >>> 12) % of);
      out.push({ id: `${r.id}:${item}`, co: p.co, region: r.id, item, missing, of });
    }
  }
  return out;
}
