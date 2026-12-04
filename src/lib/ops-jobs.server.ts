/**
 * يسجّل نجاح مهمّةٍ مجدولة أو فشلها في `ops_job_runs` (إلحاقٌ فقط) بالعميل المميّز،
 * فتقرأ لوحة «ما بقي قبل الإطلاق» عمر آخر تشغيلٍ ناجح. لا يُسقط المسارَ أبداً.
 */
export async function recordJobRun(
  job: "ops" | "dispatch" | "reconcile" | "retention",
  ok: boolean,
): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: unknown }>;
    };
    await db.rpc("ops_job_record", { _job: job, _ok: ok });
  } catch {
    // التسجيل مساعد؛ النبض الخارجي هو الإنذار.
  }
}
