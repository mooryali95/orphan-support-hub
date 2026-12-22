import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";

/**
 * كفالةٌ مالها محتجز منذ أكثر من شهر: منذ متى، وما الذي دُفع ولم يُرسل، ثم قرار المدير. لا سبب
 * الحجز هنا ولا اسم الكافل، والقاعدة تفحص الإدارة والعامل الثاني في النداءين.
 */
export type ChargeHold = {
  since: string | null;
  payments: { month: string; amount: number; currency: string; in_open_batch: boolean }[];
};

export const getChargeHold = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) =>
    callRpc<ChargeHold>(context.supabase, "admin_charge_hold_context", { _issue: data.id }),
  );

/** «ننتظر» يعود بعد شهرٍ إن بقي الحجز، و«نرد المبلغ وننهي الكفالة» يفعل الاثنين معاً. */
export const decideChargeHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        decision: z.enum(["wait", "refund"]),
        note: z.string().trim().min(5).max(500),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "admin_charge_hold_decide", {
      _issue: data.id,
      _decision: data.decision,
      _note: data.note,
    }),
  );
