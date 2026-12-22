import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  GIFT_RELATIONS,
  NO_DEDICATIONS,
  parseDedications,
  type GiftDedications,
  type GiftRelation,
} from "@/lib/gift-dedication";
import { callRpc } from "@/lib/rpc-call";

/** عمّن أُعطيت كفالات المتّصل وتعهّداته هو، بجلسته: لا يقرؤها غيره. */
export const getMyGiftDedications = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean; items: GiftDedications }> => {
    const res = await callRpc<unknown>(context.supabase, "my_gift_dedications");
    return res.ok
      ? { ok: true, items: parseDedications(res.data) }
      : { ok: false, items: NO_DEDICATIONS };
  });

/** يضع الصلة أو يغيّرها، و`null` يزيلها («عنّي»). */
export const setMyGiftDedication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        source: z.enum(["sponsorship", "pledge"]),
        id: z.string().uuid(),
        relation: z.enum(GIFT_RELATIONS).nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean; relation: GiftRelation | null }> => {
    const res = await callRpc<unknown>(context.supabase, "set_my_gift_dedication", {
      _source: data.source,
      _id: data.id,
      _relation: data.relation,
    });
    return { ok: res.ok, relation: res.ok ? data.relation : null };
  });
