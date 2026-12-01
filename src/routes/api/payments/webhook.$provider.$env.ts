import { createFileRoute } from "@tanstack/react-router";

/**
 * webhook لكل مزوّد ووضع: `/api/payments/webhook/:provider/:env`. المحوّل يُعرف من المسار
 * لا من الحمولة، والوضع يُطابَق مع جاهزية المحوّل: حدث live لمزوّدٍ تجريبي يُرفض قبل أي
 * قراءة. المعالجة نفسها في `webhook-handler.ts` (التوقيع أوّلاً، ومنع التكرار، والمطابقة).
 * المسار القديم `/api/payments/webhook` يبقى لـCreem كما هو.
 *
 * الإيقاف الطارئ لا يُغلق هذا المسار عمداً: `isProviderReady` تُسأل هنا بلا قائمة الإيقاف،
 * فأحداث جلساتٍ بدأت قبل الإيقاف (نجاحٌ متأخّر، ردٌّ، منازعة) تُسجَّل ولا يضيع مالٌ دُفع.
 * الإيقاف يمنع بدء جلساتٍ جديدة فقط (`startGuestCheckout`، `startCheckout`).
 */
const MAX_BODY = 256 * 1024;

export const Route = createFileRoute("/api/payments/webhook/$provider/$env")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const env = params.env === "live" || params.env === "test" ? params.env : null;
        const { providerById, isProviderReady } = await import("@/lib/payments/registry");
        const provider = providerById(params.provider);
        if (!env || !provider || provider.id === "manual" || !isProviderReady(provider.id, env)) {
          return new Response("not found", { status: 404 });
        }
        const raw = await request.text();
        if (raw.length > MAX_BODY) return new Response("too large", { status: 413 });
        const { handlePaymentWebhook } = await import("@/lib/payments/webhook-handler");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        type Db = Parameters<typeof handlePaymentWebhook>[3];
        const result = await handlePaymentWebhook(
          raw,
          request.headers,
          provider,
          supabaseAdmin as unknown as Db,
        );
        return new Response(result.body, { status: result.status });
      },
    },
  },
});
