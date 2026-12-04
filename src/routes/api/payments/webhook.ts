import { createFileRoute } from "@tanstack/react-router";

/**
 * المسار القديم `/api/payments/webhook`: لا يختار المزوّد من `PAYMENT_PROVIDER`
 * بعد الآن. يفوّض إلى معالجة `/api/payments/webhook/creem/live` نفسها (`handleProviderWebhook`):
 * فحص البيئة وجاهزية المحوّل، وحدّ حجم الجسم، ثم التوقيع قبل أي قراءة. ويسجّل
 * كل وصولٍ إليه كي يُنقل المزوّد إلى الرابط الجديد ثم يُحذف هذا المسار.
 */
export const Route = createFileRoute("/api/payments/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { logServerEvent } = await import("@/lib/server-log");
        logServerEvent("warn", "payments.legacy_webhook", { delegated_to: "creem/live" });
        const { handleProviderWebhook } = await import("@/lib/payments/webhook-route");
        return handleProviderWebhook(request, "creem", "live");
      },
    },
  },
});
