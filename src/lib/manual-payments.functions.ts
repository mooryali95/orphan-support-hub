import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";

/**
 * تأكيد التحويل البنكي يدوياً.
 *
 * مزوّد الدفع اليدوي لا يرسل webhook، فبغير هذا المسار تبقى كل كفالة
 * عالقة عند «بانتظار الدفع» إلى الأبد وإن وصل المال فعلاً. التأكيد هنا
 * يسلك نفس مسار الـwebhook تماماً: دفعة مدفوعة، ثم تفعيل العقد، ثم
 * إعلان الكافل — فلا يختلف أثر التحويل البنكي عن أثر البطاقة.
 *
 * الصلاحية تُفحص في القاعدة بعميل المستخدم، ولا مفتاح خدمةٍ هنا.
 */

/** `mark`: سجّله مديرٌ وينتظر الثاني، أو أخذ صاحبه بيانات التحويل، أو طلبٌ لم يُدفع بعد. */
export type AwaitingTransfer = {
  id: string;
  amount: number;
  currency: string;
  type: string;
  created_at: string;
  name: string;
  code: string;
  mark: "recorded" | "announced" | "asked";
};

/** من ينتظر تحويلاً، والمال الذي وصل أوّلاً: ترتيبه وحدّه في القاعدة (`admin_awaiting_transfers`). */
export const listAwaitingTransfers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const res = await callRpc<{ total: number; rows: AwaitingTransfer[] }>(
      context.supabase,
      "admin_awaiting_transfers",
    );
    if (res.ok) return { allowed: true as const, ...res.data };
    if (res.error.includes("admin_only")) return { allowed: false as const };
    // تعذّر، لا «فارغة»: الشاشة تقول ذلك وتعيد.
    throw new Error("admin_awaiting_transfers");
  });

/**
 * تأكيد الاستلام بمطابقةٍ لا بضغطة (UX-15).
 *
 * كان التأكيد يُرسل معرّف الكفالة وحده، ويكتب بمفتاح الخدمة دفعةً بالمبلغ
 * المتوقَّع لا بما وصل، بلا تاريخ قيدٍ ولا مرجعٍ بنكي ولا أثرٍ لمن أكّد.
 * الآن يمرّ بـ`confirm_manual_transfer` في القاعدة بعميل المستخدم: الدور
 * يُفحص هناك، ولا تفعيل بلا المبلغ المستلَم وعملته وتاريخ القيد والمرجع،
 * والفرق لا يمرّ إلا بإقرارٍ وملاحظة، والأثر يُكتب في المعاملة نفسها.
 */
export const confirmManualTransfer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        sponsorshipId: z.string().uuid(),
        receivedAmount: z.number().positive().max(1_000_000),
        currency: z
          .string()
          .trim()
          .regex(/^[A-Za-z]{3}$/),
        valueDate: z
          .string()
          .trim()
          .regex(/^\d{4}-\d{2}-\d{2}$/),
        bankReference: z.string().trim().min(3).max(120),
        acceptMismatch: z.boolean().optional(),
        note: z.string().trim().max(400).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: res, error } = await (
      context.supabase as unknown as {
        rpc: (
          fn: string,
          args: Record<string, unknown>,
        ) => PromiseLike<{
          data: { state?: string; returned?: boolean } | null;
          error: { code?: string; message: string; hint?: string } | null;
        }>;
      }
    ).rpc("confirm_manual_transfer", {
      _sponsorship: data.sponsorshipId,
      _received_amount: data.receivedAmount,
      _currency: data.currency.toUpperCase(),
      _value_date: data.valueDate,
      _bank_reference: data.bankReference,
      _accept_mismatch: data.acceptMismatch ?? false,
      _note: data.note ?? null,
    });
    // شخصان (LB-TRANSFER): الأوّل يُسجّل، وغيره يؤكّد بالقيم نفسها.
    if (!error)
      return {
        ok: true as const,
        // `returned`: سبقه غيره إلى الطفل أو أُغلق طلبه، فقُيّد ما وصل ليُردّ إليه ولم تبدأ كفالة.
        state: res?.state === "recorded" ? "recorded" : res?.returned ? "returned" : "confirmed",
      } as const;
    if (error.hint === "second_approver_required")
      return { ok: false as const, code: "same_person" as const };
    return { ok: false as const, code: CONFIRM_REFUSALS[error.code ?? ""] ?? ("failed" as const) };
  });

/** رموز القاعدة إلى رمزٍ تقوله الشاشة بلغة قارئها (`RECONCILE_COPY.errors`). */
const CONFIRM_REFUSALS: Record<
  string,
  "not_authorised" | "differs" | "ref_used" | "not_waiting" | "not_same" | "bad_values"
> = {
  "42501": "not_authorised",
  "23514": "differs",
  "23505": "ref_used",
  "55000": "not_waiting",
  "22000": "not_same",
  "22023": "bad_values",
};
