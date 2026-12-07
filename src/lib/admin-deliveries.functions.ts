import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  deliveryErrorOf,
  isDeliveryProofPath,
  type DeliveryError,
  type OwnerWeeklySummary,
  type PendingDeliveryRow,
} from "@/lib/admin-deliveries";
import { sessionIsStrong } from "@/lib/session-aal";

/**
 * تأكيد وصول الدعم من الإدارة. `is_admin` يُفحص هنا ثم في القاعدة بعميل المستخدم
 * نفسه، والجلسة تحتاج aal2 قبل أيّ نداء (`mfa_required`). روابط المستندات تُوقَّع
 * بعميل المشرف عبر سياسة الخزنة نفسها، فلا كشفٌ عامّ جديد. التدقيق في القاعدة.
 */
type UserClient = {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  storage: {
    from(bucket: string): {
      createSignedUrls(
        paths: string[],
        ttl: number,
      ): PromiseLike<{
        data: Array<{ path: string | null; signedUrl: string | null }> | null;
        error: unknown;
      }>;
    };
  };
};

const SIGNED_SECONDS = 10 * 60;

async function isAdmin(client: UserClient) {
  const { data, error } = await client.rpc("is_admin");
  return !error && data === true;
}

type RawRow = Omit<PendingDeliveryRow, "proofs"> & {
  proofs: Array<{ path: string; uploaded_at: string }> | null;
};

export const listPendingDeliveries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const client = context.supabase as unknown as UserClient;
    const none: PendingDeliveryRow[] = [];
    if (!(await isAdmin(client))) return { allowed: false as const, mfa: false, rows: none };
    if (!sessionIsStrong(context.claims)) return { allowed: false as const, mfa: true, rows: none };
    const { data, error } = await client.rpc("admin_pending_deliveries");
    if (error) {
      if (deliveryErrorOf(error.message) === "mfa_required") {
        return { allowed: false as const, mfa: true, rows: none };
      }
      throw new Error("تعذّر تحميل ما ينتظر تأكيد الوصول");
    }
    const raw = ((data ?? []) as RawRow[]).map((r) => ({
      ...r,
      proofs: (r.proofs ?? []).filter((p) => isDeliveryProofPath(r.orphan_id, r.id, p.path)),
    }));
    const paths = raw.flatMap((r) => r.proofs.map((p) => p.path));
    const urls = new Map<string, string>();
    if (paths.length > 0) {
      const { data: signed } = await client.storage
        .from("orphan-documents")
        .createSignedUrls(paths, SIGNED_SECONDS);
      for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    }
    const rows: PendingDeliveryRow[] = raw.map((r) => ({
      ...r,
      proofs: r.proofs.map((p) => ({ ...p, url: urls.get(p.path) ?? null })),
    }));
    return { allowed: true as const, mfa: false, rows };
  });

export const adminConfirmDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        disbursementId: z.string().uuid(),
        proofPath: z.string().trim().min(3).max(500),
        note: z.string().trim().max(1000).optional(),
      })
      .parse(input),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: true; error: null } | { ok: false; error: DeliveryError }> => {
      const client = context.supabase as unknown as UserClient;
      if (!(await isAdmin(client))) return { ok: false, error: "delivery_denied" };
      if (!sessionIsStrong(context.claims)) return { ok: false, error: "mfa_required" };
      const { error } = await client.rpc("confirm_disbursement_delivery", {
        _disbursement: data.disbursementId,
        _proof_path: data.proofPath,
        _note: data.note || null,
      });
      return error
        ? { ok: false, error: deliveryErrorOf(error.message) }
        : { ok: true, error: null };
    },
  );

/** الملخّص الأسبوعي للمالك (O1): `is_admin` هنا ثم في القاعدة، وaal2 قبل النداء. */
export const getOwnerWeeklySummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const client = context.supabase as unknown as UserClient;
    if (!(await isAdmin(client))) return { allowed: false as const, mfa: false, summary: null };
    if (!sessionIsStrong(context.claims)) {
      return { allowed: false as const, mfa: true, summary: null };
    }
    const { data, error } = await client.rpc("admin_weekly_summary");
    if (error) {
      if (deliveryErrorOf(error.message) === "mfa_required") {
        return { allowed: false as const, mfa: true, summary: null };
      }
      throw new Error("تعذّر تحميل الملخّص الأسبوعي");
    }
    return { allowed: true as const, mfa: false, summary: data as OwnerWeeklySummary };
  });
