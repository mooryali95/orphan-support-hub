import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";

/**
 * كفالةٌ مالها محتجز منذ أكثر من شهر، أو غادر طفلها، أو انتهت بغير طلب صاحبها: منذ متى، وما الذي دُفع
 * ولم يُرسل، وما دُفع قبل انتقال الطفل ولم يُقل أسُوّي أم لا (`undecided`، يُقال قبل الرد)، ثم قرار المدير. لا سبب الحجز هنا ولا اسم الكافل، والقاعدة تفحص الإدارة والعامل الثاني في النداءين.
 */
export type ChargeHold = {
  cause: "held" | "left" | "ended";
  country: string;
  since: string | null;
  payments: { month: string; amount: number; currency: string; in_open_batch: boolean }[];
  undecided: { month: string; amount: number; currency: string }[];
  /** الطفل مجمّد للمراجعة: الردّ وإنهاء الكفالة لمسؤول الحماية، والانتظار لأيّ مدير. */
  officer_decides: boolean;
};

export const getChargeHold = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => issueId.parse(input))
  .handler(async ({ data, context }) =>
    callRpc<ChargeHold>(context.supabase, "admin_charge_hold_context", { _issue: data.id }),
  );

/**
 * ردٌّ بتحويلٍ بنكي لدفعةٍ وصلت بتحويلٍ بنكي: لا مزوّد يخبرنا به، فيسجّله مديرٌ ويؤكّده آخر. القاعدة تفحص
 * الإدارة والعامل الثاني، وأنّ المؤكِّد غير المسجِّل، وأنّ أيّاً منهما ليس صاحب الجهة.
 */
export type BankRefund = {
  amount: number;
  currency: string;
  paid_reference: string | null;
  paid_on: string | null;
  recorded: { returned_on: string; reference: string; note: string; mine: boolean } | null;
};

const issueId = z.object({ id: z.string().uuid() });
const reason = z.string().trim().min(5).max(500);

export const getBankRefund = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => issueId.parse(input))
  .handler(async ({ data, context }) =>
    callRpc<BankRefund>(context.supabase, "admin_bank_refund_context", { _issue: data.id }),
  );

export const recordBankRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    issueId
      .extend({
        returnedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reference: z.string().trim().min(3).max(100),
        note: reason,
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "admin_bank_refund_record", {
      _issue: data.id,
      _returned_on: data.returnedOn,
      _reference: data.reference,
      _note: data.note,
    }),
  );

export const decideBankRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    issueId.extend({ confirm: z.boolean(), note: reason }).parse(input),
  )
  .handler(async ({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "admin_bank_refund_decide", {
      _issue: data.id,
      _confirm: data.confirm,
      _note: data.note,
    }),
  );

/** «ننتظر» يعود بعد شهرٍ إن بقي الحجز، و«نرد المبلغ وننهي الكفالة» يفعل الاثنين معاً. */
export const decideChargeHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        decision: z.enum(["wait", "refund"]),
        note: reason,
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
