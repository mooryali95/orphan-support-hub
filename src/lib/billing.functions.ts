import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CardPageResult } from "@/lib/card-page.server";
import { callRpc } from "@/lib/rpc-call";

/** حال عطاء صاحب الجلسة (`my_giving_state`): الشهر المتعثّر ما دام المزوّد يقول إنه لم يُدفع. */
export type GivingState = {
  sponsorships: { id: string; past_due_month: string | null }[];
};

export const getMyGivingState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GivingState & { ok: boolean }> => {
    const res = await callRpc<GivingState | null>(context.supabase, "my_giving_state");
    return res.ok
      ? { ok: true, sponsorships: res.data?.sponsorships ?? [] }
      : { ok: false, sponsorships: [] };
  });

/**
 * «حدّث بطاقتك»: يفتح صفحة البطاقة لدى المزوّد. الرفض رمزٌ ثابت تكتبه الشاشة بلغة القارئ،
 * والرابط يُطلب من جديد مع كلّ ضغطة ولا يُحفظ.
 */
export const openBillingPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ sponsorshipId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }): Promise<CardPageResult> => {
    const { openCardPage } = await import("@/lib/card-page.server");
    const { hitRateLimit } = await import("@/lib/rate-limit");
    const { loadStoppedProviders, providerById } = await import("@/lib/payments");
    const { isProviderReady, paymentEnv } = await import("@/lib/payments/registry");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { logServerError } = await import("@/lib/server-log");
    const { untypedRpc } = await import("@/lib/rpc-call");
    const db = untypedRpc(supabaseAdmin);
    return openCardPage(
      {
        rpc: (fn, args) => db.rpc(fn, args),
        allowed: async () => (await hitRateLimit("portal", `u:${context.userId}`)).allowed,
        provider: async (id) =>
          isProviderReady(id, paymentEnv(), await loadStoppedProviders(db as never))
            ? providerById(id)
            : null,
        onError: (step) =>
          logServerError("billing.portal_failed", step, { sponsorship: data.sponsorshipId }),
      },
      { userId: context.userId, sponsorshipId: data.sponsorshipId },
    );
  });
