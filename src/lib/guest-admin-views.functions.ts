import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  HISTORY_PAGE_SIZE,
  normalizeReceiptQuery,
  type GuestAdminRow,
  type NotificationsQueue,
  type ReviewHistoryRow,
} from "@/lib/guest-admin-views";

/**
 * قراءات الإدارة لدعم الضيف وطابور البريد. `is_admin` يُفحص هنا ثم في كلّ دالّةٍ
 * في القاعدة بعميل المستخدم نفسه؛ لا عميل مميّز، ولا نصّ رسالة، ولا بريد كامل،
 * ولا هويّة طفل.
 */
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

export const getNotificationsQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const client = context.supabase as unknown as UserRpc;
    if (!(await isAdmin(client))) return { allowed: false as const, queue: null };
    const { data, error } = await client.rpc("admin_notifications_queue");
    if (error) throw new Error("تعذّر تحميل طابور البريد");
    return { allowed: true as const, queue: data as NotificationsQueue };
  });

export const listGuestReviewHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ before: z.string().datetime({ offset: true }).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const client = context.supabase as unknown as UserRpc;
    if (!(await isAdmin(client))) return { allowed: false as const, rows: [], more: false };
    const { data: rows, error } = await client.rpc("admin_guest_review_history", {
      _before: data.before ?? null,
      _limit: HISTORY_PAGE_SIZE + 1,
    });
    if (error) throw new Error("تعذّر تحميل سجلّ المراجعات");
    const all = (rows ?? []) as ReviewHistoryRow[];
    return {
      allowed: true as const,
      rows: all.slice(0, HISTORY_PAGE_SIZE),
      more: all.length > HISTORY_PAGE_SIZE,
    };
  });

export const listGuestUnclaimed = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const client = context.supabase as unknown as UserRpc;
    if (!(await isAdmin(client))) return { allowed: false as const, rows: [] };
    const { data, error } = await client.rpc("admin_guest_unclaimed", { _limit: 200 });
    if (error) throw new Error("تعذّر تحميل الدعم غير المربوط");
    return { allowed: true as const, rows: (data ?? []) as GuestAdminRow[] };
  });

export const searchGuestReceipt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ q: z.string().max(60) }).parse(input))
  .handler(async ({ data, context }) => {
    const client = context.supabase as unknown as UserRpc;
    if (!(await isAdmin(client))) throw new Error("غير مصرّح");
    const q = normalizeReceiptQuery(data.q);
    if (!q) return { rows: [] as GuestAdminRow[], invalid: true };
    const { data: rows, error } = await client.rpc("admin_guest_receipt_search", { _q: q });
    if (error) throw new Error("تعذّر البحث");
    return { rows: (rows ?? []) as GuestAdminRow[], invalid: false };
  });
