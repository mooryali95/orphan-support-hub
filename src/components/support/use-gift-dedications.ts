import { useQuery } from "@tanstack/react-query";

import { useDataFn, useDataKey } from "@/lib/data-port";
import type { GiftDedications } from "@/lib/gift-dedication";
import { getMyGiftDedications } from "@/lib/gift-dedication.functions";

export const GIFT_DEDICATIONS_KEY = ["gift-dedications"] as const;
export type GiftDedicationsAnswer = { ok: boolean; items: GiftDedications };

/**
 * عمّن أُعطيت كفالات المتّصل وتعهّداته: قراءةٌ واحدة تتشاركها كلّ البطاقات في الصفحة، ومن
 * التجربة نسختها في متصفّح الزائر. فشل القراءة يُخفي السطر ولا يعطّل الصفحة.
 */
export function useGiftDedications(): GiftDedications | undefined {
  const read = useDataFn("gifts.dedications", getMyGiftDedications);
  const q = useQuery({
    queryKey: useDataKey(GIFT_DEDICATIONS_KEY),
    queryFn: () => read() as Promise<GiftDedicationsAnswer>,
  });
  return q.data?.ok ? q.data.items : undefined;
}
