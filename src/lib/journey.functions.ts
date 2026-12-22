import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { gaveByCurrency, renderMonthlyDigest, type MonthlyDigest } from "@/lib/email/templates";
import { isSponsorVisible } from "@/lib/event-labels";

/**
 * «رحلتي» وملخّص آخر ثلاثين يوماً.
 *
 * الخطّ الزمني يُجمع في القاعدة (my_journey_feed) لأن كل مصدرٍ فيه محكومٌ
 * بنطاقه؛ جمعه هنا كان يعني قراءة ما لا يحقّ ثم إخفاءه.
 */

type RpcClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};
const rpc = (client: unknown) => client as RpcClient;

export type FeedItem = {
  kind: "timeline" | "pledge" | "unit" | "trait";
  type: string;
  at: string;
  orphan: string | null;
  orphan_id: string | null;
  text: string | null;
};

export const getMyJourneyFeed = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await rpc(context.supabase).rpc("my_journey_feed", { _limit: 40 });
    if (error) return [] as FeedItem[];
    // ما هو عملٌ داخلي (رفع تقريرٍ لم يُراجَع، إعادةٌ للتصحيح) لا يصل الكافل.
    return ((data ?? []) as FeedItem[]).filter((f) => isSponsorVisible(f.type));
  });

const DIGEST_DAYS = 30;

/** ملخّص آخر ثلاثين يوماً كما يُعرض في الصفحة. لا يُرسل بالبريد، ولا يقول إنّه سيُرسل. */
export const previewMonthlyDigest = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => {
    const locale = (input as { locale?: unknown } | undefined)?.locale;
    return { locale: typeof locale === "string" && /^[a-z]{2,3}$/.test(locale) ? locale : "ar" };
  })
  .handler(async ({ context, data: { locale } }) => {
    const since = new Date(Date.now() - DIGEST_DAYS * 86_400_000).toISOString();
    const [digest, payments] = await Promise.all([
      rpc(context.supabase).rpc("my_monthly_digest"),
      context.supabase
        .from("sponsorship_payments")
        .select("amount, refunded_amount, currency")
        .eq("sponsor_id", context.userId)
        .eq("status", "paid")
        .gte("paid_at", since),
    ]);
    if (digest.error || payments.error) return { ok: false as const, html: null, subject: null };
    const { appBaseUrl } = await import("@/lib/env.server");
    const base = appBaseUrl() ?? "";
    const counts = digest.data as Omit<MonthlyDigest, "gave">;
    const mail = renderMonthlyDigest(
      "",
      {
        ...counts,
        gave: gaveByCurrency(payments.data as unknown as Parameters<typeof gaveByCurrency>[0]),
      },
      base,
      locale,
    );
    return { ok: true as const, html: mail.html, subject: mail.subject };
  });
