import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OwnerWeeklySummary } from "@/lib/admin-deliveries";
import { sessionIsStrong } from "@/lib/session-aal";

type UserClient = {
  rpc(
    fn: string,
    args?: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

async function isAdmin(client: UserClient) {
  const { data, error } = await client.rpc("is_admin");
  return !error && data === true;
}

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
      if (error.message.includes("mfa_required")) {
        return { allowed: false as const, mfa: true, summary: null };
      }
      throw new Error("تعذّر تحميل الملخّص الأسبوعي");
    }
    return { allowed: true as const, mfa: false, summary: data as OwnerWeeklySummary };
  });
