/**
 * باب webhook لكل مزوّد ووضع، مشتركٌ بين `/api/payments/webhook/$provider/$env`
 * والمسار القديم الذي يفوّض إليه. المحوّل من المسار لا من الحمولة، والوضع يُطابَق
 * مع جاهزيته قبل أي قراءة، والجسم محدود الحجم.
 */
export const MAX_WEBHOOK_BODY = 256 * 1024;

export async function handleProviderWebhook(
  request: Request,
  providerParam: string,
  envParam: string,
): Promise<Response> {
  const env = envParam === "live" || envParam === "test" ? envParam : null;
  const { providerById, isProviderReady } = await import("@/lib/payments/registry");
  const provider = providerById(providerParam);
  if (!env || !provider || provider.id === "manual" || !isProviderReady(provider.id, env)) {
    return new Response("not found", { status: 404 });
  }
  const raw = await request.text();
  if (raw.length > MAX_WEBHOOK_BODY) return new Response("too large", { status: 413 });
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
}
