import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { TRANSFER_PAGE_SIZE, toTransferRows } from "@/lib/claim-transfer-log";

/**
 * طابور الإدارة لدعم الضيف: ما ينتظر المراجعة (دفعةٌ لا تطابق ما حُفظ)، وما بعد
 * ردٍّ جزئيّ أو كامل أو منازعة. لا يبقى شيءٌ منها صامتاً: يظهر حتى يقرّه مشرفٌ
 * بملاحظة، وكلّ حدثٍ ماليّ جديد يعيده.
 *
 * الطبقة تنقل ولا تحرس وحدها: `is_admin` يُفحص هنا، ثم في كلّ دالّةٍ في القاعدة
 * (`admin_guest_review_queue` و`admin_guest_review_resolve`) بعميل المستخدم نفسه.
 * البريد يُعرض تلميحاً؛ المطابقة برقم الإيصال ومرجع المزوّد.
 */

export type GuestReviewItem = {
  id: string;
  status: string;
  review_reason: string | null;
  amount: number;
  currency: string;
  paid_amount: number | null;
  paid_currency: string | null;
  refunded_amount: number;
  receipt_no: string | null;
  provider: string | null;
  provider_payment_id: string | null;
  paid_at: string | null;
  updated_at: string;
  /** بصمةُ الصفّ كما عُرض: تعود مع القرار، ويُردّ `stale_view` إن تغيّر بعدها. */
  view?: string;
  country: string;
  claimed: boolean;
  /** كفالةٌ بدأها هذا الدعم ودُفع منها شهرٌ بعده وما زالت قائمة. */
  sponsorship_continues?: boolean;
  email_hint: string | null;
  /** خصومٌ أخرى على البطاقة لم تُردّ بعد: هي ما يُردّ، لا الدفعة الأولى. */
  extra_charges?: {
    provider: string | null;
    provider_payment_id: string | null;
    amount: number;
    currency: string;
    charged_at: string | null;
  }[];
};

type UserRpc = {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

async function isAdmin(client: UserRpc) {
  const { data, error } = await client.rpc("is_admin");
  return !error && data === true;
}

export const listGuestReviews = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const client = context.supabase as unknown as UserRpc;
    if (!(await isAdmin(client))) return { allowed: false as const, rows: [] };
    const { data, error } = await client.rpc("admin_guest_review_queue");
    if (error) throw new Error("تعذّر تحميل طابور الدعم بلا حساب");
    return { allowed: true as const, rows: (data ?? []) as GuestReviewItem[] };
  });

export const resolveGuestReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        guestId: z.string().uuid(),
        action: z.enum(["acknowledge", "dispute_won"]),
        note: z.string().trim().min(3).max(1000),
        view: z.string().max(64).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const client = context.supabase as unknown as UserRpc;
    if (!(await isAdmin(client))) throw new Error("غير مصرّح");
    const { error } = await client.rpc("admin_guest_review_resolve", {
      _guest: data.guestId,
      _action: data.action,
      _note: data.note,
      ...(data.view && { _view: data.view }),
    });
    if (error?.message === "stale_view") return { ok: false as const, error: "stale_view" };
    if (error) throw new Error("تعذّر حفظ القرار");
    return { ok: true as const };
  });

/**
 * سجلّ نقل الدعم: قراءةٌ فقط، صفحةٌ بعد صفحة بمؤشّر (التاريخ، المعرّف). `is_admin`
 * هنا ثم في `admin_guest_claim_transfer_log`؛ التلميحات مقنّعة ولا طفل فيها.
 */
export const listClaimTransfers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        beforeAt: z.string().datetime({ offset: true }).optional(),
        beforeId: z.string().uuid().optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const client = context.supabase as unknown as UserRpc;
    if (!(await isAdmin(client))) return { allowed: false as const, rows: [], more: false };
    const { data: rows, error } = await client.rpc("admin_guest_claim_transfer_log", {
      _limit: TRANSFER_PAGE_SIZE + 1,
      _before_at: data.beforeAt ?? null,
      _before_id: data.beforeId ?? null,
    });
    if (error) throw new Error("تعذّر تحميل سجلّ نقل الدعم");
    const all = toTransferRows(rows);
    return {
      allowed: true as const,
      rows: all.slice(0, TRANSFER_PAGE_SIZE),
      more: all.length > TRANSFER_PAGE_SIZE,
    };
  });
