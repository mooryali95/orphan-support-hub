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
  /**
   * قيل لصاحبها إن المبلغ يُرد إليه، ثم أُعيد السؤال: `mine` وعد القارئ نفسه فيجيب غيره، و`recorded` خرج
   * من البنك وينتظر التأكيد، و`send` لا شيء يقف في طريق إرساله.
   */
  again?: { mine: boolean; recorded: boolean; send: boolean } | null;
  /** «نرد» تنهي كفالةً ما زالت قائمة. */
  ends: boolean;
  /** بصمةُ ما رآه القارئ: تعود مع قراره، ويُرفض `stale_view` إن تغيّر المال أو حال الكفالة بعدها. */
  view: string;
  payments: {
    month: string;
    amount: number;
    currency: string;
    in_open_batch: boolean;
    /** من الوعد نفسه ونازعه صاحبه لدى بنكه: لا يُرسل ولا يُرد حتى يُحكم فيه. */
    disputed?: boolean;
  }[];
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
 * ردٌّ بتحويلٍ بنكي لدفعةٍ وُعد صاحبها بردّها: وصلت بتحويل، أو ببطاقةٍ لا يردّها المزوّد. لا أحد يخبرنا به، فيسجّله مديرٌ ويؤكّده آخر. القاعدة تفحص
 * الإدارة والعامل الثاني، وأنّ المؤكِّد غير المسجِّل، وأنّ أيّاً منهما ليس صاحب الجهة.
 */
export type BankRefund = {
  /** ما بقي على ردّه الآن. وما خرج فعلاً في `recorded` كما كُتب. */
  amount: number;
  currency: string;
  paid_reference: string | null;
  paid_on: string | null;
  /** دُفع لدى مزوّد: لوحتُه بابُه الأوّل. */
  by_provider?: boolean;
  recorded: {
    id: string;
    amount: number;
    returned_on: string;
    reference: string;
    note: string;
    mine: boolean;
    /** تحويلٌ واحد يردّ دفعاتٍ للكافل نفسه: عددُها، ومبلغُه كلُّه كما في كشف الحساب. */
    payments?: number;
    total?: number | null;
  } | null;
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
        amount: z.number().positive().max(999_999_999),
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
      _amount: data.amount,
    }),
  );

export const decideBankRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    issueId.extend({ refund: z.string().uuid(), confirm: z.boolean(), note: reason }).parse(input),
  )
  .handler(async ({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "admin_bank_refund_decide", {
      _issue: data.id,
      _confirm: data.confirm,
      _note: data.note,
      _refund: data.refund,
    }),
  );

/**
 * «ننتظر» يعود بعد شهرٍ إن بقي الحجز، و«نرد المبلغ وننهي الكفالة» يفعل الاثنين معاً. و«يُرسل» (`send`) لما
 * أُعيد سؤاله بعد وعدٍ بالرد: يقولها غير من وعد، ويصل الكافل سطرٌ واحد إن القرار تغيّر.
 */
export const decideChargeHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        decision: z.enum(["wait", "refund", "send"]),
        note: reason,
        view: z.string().min(1).max(64),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "admin_charge_hold_decide", {
      _issue: data.id,
      _decision: data.decision,
      _note: data.note,
      _view: data.view,
    }),
  );
