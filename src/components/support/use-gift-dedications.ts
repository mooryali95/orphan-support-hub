import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useDataFn, useDataKey } from "@/lib/data-port";
import type { GiftDedications, GiftRelation, GiftSource } from "@/lib/gift-dedication";
import { getMyGiftDedications, setMyGiftDedication } from "@/lib/gift-dedication.functions";

type Answer = { ok: boolean; items: GiftDedications };

/**
 * عمّن أُعطيت كفالات المتّصل وتعهّداته: قراءةٌ واحدة تتشاركها كلّ البطاقات في الصفحة، ومن
 * التجربة نسختها في متصفّح الزائر. فشل القراءة يُخفي السطر ولا يعطّل الصفحة.
 */
export function useGiftDedications(): GiftDedications | undefined {
  const read = useDataFn("gifts.dedications", getMyGiftDedications);
  const q = useQuery({
    queryKey: useDataKey(["gift-dedications"]),
    queryFn: () => read() as Promise<Answer>,
  });
  return q.data?.ok ? q.data.items : undefined;
}

/** يحفظ الصلة (`null` يزيلها) ثم يقولها للبطاقات كلّها. يعيد هل حُفظت. */
export function useSetGiftDedication(): (
  source: GiftSource,
  id: string,
  relation: GiftRelation | null,
) => Promise<boolean> {
  const client = useQueryClient();
  const key = useDataKey(["gift-dedications"]);
  const set = useDataFn("gifts.setDedication", setMyGiftDedication);
  return async (source, id, relation) => {
    const res = await set({ data: { source, id, relation } }).catch(() => null);
    if (!res?.ok) return false;
    client.setQueryData<Answer>(key, (old) => {
      if (!old) return old;
      const at = source === "sponsorship" ? "sponsorships" : "pledges";
      const rest = old.items[at].filter((row) => row.id !== id);
      return {
        ...old,
        items: { ...old.items, [at]: relation ? [...rest, { id, relation }] : rest },
      };
    });
    return true;
  };
}
