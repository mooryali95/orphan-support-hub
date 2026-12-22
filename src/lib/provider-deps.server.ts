import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { CardPageDeps } from "@/lib/card-page.server";
import { loadStoppedProviders, providerById } from "@/lib/payments";
import { isProviderReady, paymentEnv } from "@/lib/payments/registry";
import { hitRateLimit } from "@/lib/rate-limit";
import { untypedRpc } from "@/lib/rpc-call";
import { logServerError } from "@/lib/server-log";

/**
 * ما تحتاجه ضغطةُ كافلٍ تصل المزوّد («حدّث بطاقتك» و«تابع الكفالة»): عدّادٌ واحد لهما، والإيقاف
 * الطارئ والأسرار قبل كلّ طلب، وسجلٌّ يحمل اسم الخطوة وحده.
 */
export function providerDeps(userId: string, event: string, sponsorshipId: string): CardPageDeps {
  const db = untypedRpc(supabaseAdmin);
  return {
    rpc: (fn, args) => db.rpc(fn, args),
    allowed: async () => (await hitRateLimit("portal", `u:${userId}`)).allowed,
    provider: async (id) =>
      isProviderReady(id, paymentEnv(), await loadStoppedProviders(db as never))
        ? providerById(id)
        : null,
    onError: (step) => logServerError(event, step, { sponsorship: sponsorshipId }),
  };
}
