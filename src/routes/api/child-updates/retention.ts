import { createFileRoute } from "@tanstack/react-router";

import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/**
 * استبقاء وسائط تحديثات الطفل — يستدعيها المجدول يومياً:
 *   POST /api/child-updates/retention  Authorization: Bearer $LOVABLE_CRON_SECRET
 *
 * تحذف من خزنة `child-updates` ملفّات المرفوض بعد 30 يوماً، وتحديثات الطفل
 * المؤرشَف بلا كفالةٍ قائمة بعد CHILD_UPDATES_ARCHIVE_DAYS (365 افتراضاً)، ثم
 * تمحو صفوفها. التفاصيل في `@/lib/child-updates-retention`.
 *
 * كمسارات المجدول الأخرى: حدّ معدّلٍ قبل السرّ، والخطأ يُسجَّل بمرجع الطلب،
 * وينقر نبض HEARTBEAT_URL_RETENTION بعد كلّ تشغيل.
 *
 * ويستدعي بعدها `retention_purge`: كنس الجداول التشغيلية المؤقّتة بمُدد
 * `retention_purge_config` (معطّلةٌ حتى الاعتماد القانوني)، ويسجّل أعداده في
 * `retention_purge_runs`؛ وتعثّره يقلب النبض فشلاً.
 *
 * وقبله صور إيصالات التسليم في `transfer-slips` (`@/lib/transfer-slips-retention`)، وتعثّرها كذلك.
 */
async function guard(request: Request): Promise<Response | null> {
  const { hitRateLimit, identityOf, tooManyRequests } = await import("@/lib/rate-limit");
  const verdict = await hitRateLimit("cron", await identityOf(request));
  if (!verdict.allowed) return tooManyRequests(verdict);
  return authenticateCronRequest(request);
}

export const Route = createFileRoute("/api/child-updates/retention")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const denied = await guard(request);
        if (denied) return denied;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { archiveDaysFrom, runChildUpdatesRetention } =
          await import("@/lib/child-updates-retention");
        const { logServerError, logServerEvent } = await import("@/lib/server-log");
        const { pingHeartbeat } = await import("@/lib/heartbeat.server");
        const { recordJobRun } = await import("@/lib/ops-jobs.server");
        type Db = Parameters<typeof runChildUpdatesRetention>[0];
        try {
          const summary = await runChildUpdatesRetention(
            supabaseAdmin as unknown as Db,
            archiveDaysFrom(process.env["CHILD_UPDATES_ARCHIVE_DAYS"]),
          );
          logServerEvent("info", "child_updates.retention.run", { summary });
          // فشلها لا يوقف كنس الجداول بعدها، ويقلب النبض.
          let slipsOk = false;
          try {
            const { runTransferSlipsRetention } = await import("@/lib/transfer-slips-retention");
            const slips = await runTransferSlipsRetention(supabaseAdmin as unknown as Db);
            slipsOk = slips.failed === 0;
            logServerEvent("info", "transfer_slips.retention.run", { slips });
          } catch (cause) {
            logServerError("transfer_slips.retention.failed", cause);
          }
          const purge = await (
            supabaseAdmin as unknown as {
              rpc: (
                fn: string,
              ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
            }
          ).rpc("retention_purge");
          if (purge.error) logServerError("retention.purge.failed", purge.error);
          else logServerEvent("info", "retention.purge.run", { purge: purge.data });
          const good = summary.storageFailed === 0 && slipsOk && !purge.error;
          pingHeartbeat("HEARTBEAT_URL_RETENTION", good);
          await recordJobRun("retention", good);
          return Response.json({
            ok: true,
            ...summary,
            slips_ok: slipsOk,
            purge_ok: !purge.error,
          });
        } catch (error) {
          const ref = logServerError("child_updates.retention.failed", error);
          pingHeartbeat("HEARTBEAT_URL_RETENTION", false);
          await recordJobRun("retention", false);
          return Response.json({ ok: false, error: "retention_failed", ref }, { status: 503 });
        }
      },
    },
  },
});
