import { createFileRoute } from "@tanstack/react-router";

/**
 * webhook لكل مزوّد ووضع: `/api/payments/webhook/:provider/:env`. المحوّل يُعرف من المسار
 * لا من الحمولة، والوضع يُطابَق مع جاهزية المحوّل: حدث live لمزوّدٍ تجريبي يُرفض قبل أي
 * قراءة. المعالجة نفسها في `webhook-handler.ts` (التوقيع أوّلاً، ومنع التكرار، والمطابقة).
 * المسار القديم `/api/payments/webhook` يفوّض إلى `creem/live` هنا (`webhook-route.ts`).
 *
 * الإيقاف الطارئ لا يُغلق هذا المسار عمداً: `isProviderReady` تُسأل هنا بلا قائمة الإيقاف،
 * فأحداث جلساتٍ بدأت قبل الإيقاف (نجاحٌ متأخّر، ردٌّ، منازعة) تُسجَّل ولا يضيع مالٌ دُفع.
 * الإيقاف يمنع بدء جلساتٍ جديدة فقط (`startGuestCheckout`، `startCheckout`).
 */
export const Route = createFileRoute("/api/payments/webhook/$provider/$env")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { handleProviderWebhook } = await import("@/lib/payments/webhook-route");
        return handleProviderWebhook(request, params.provider, params.env);
      },
    },
  },
});
