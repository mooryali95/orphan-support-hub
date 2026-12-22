import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * مراقبة تصريف الإشعارات.
 *
 * ثلاثة أسئلة تجيب عنها هذه الدالة: هل المخطط جاهز أصلاً، وكم فشل خلال
 * آخر ٢٤ ساعة، وهل الفشل عارض أم متكرّر من قاعدة البيانات — والحالة
 * الأخيرة هي التي تستحقّ تنبيهاً لأنها تعني قاعدة متأخّرة عن الهجرات
 * لا مزوّد بريد متعثّراً.
 *
 * السجلّ بعميل المستخدم، وعدّ الطابور الشامل بعميل خادمي بعد التحقق من الإدارة.
 */

export type DispatchHealth = {
  schema: { ready: boolean; missing: string[] };
  runs24h: number;
  failedRuns24h: number;
  dbErrorRuns24h: number;
  sent24h: number;
  failedEmails24h: number;
  attempts24h: number;
  queue: { pending: number; failed: number };
  lastRun: {
    at: string;
    ok: boolean;
    provider: string | null;
    sent: number;
    failed: number;
    errorKind: string | null;
    error: string | null;
  } | null;
  alerts: string[];
};

/** يطابق `notification_protected` في القاعدة (20261230120000). */
const NOT_PROTECTION_MAIL = "entity.is.null,entity.not.like.safeguarding%";

export const getDispatchHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("is_admin");
    if (roleError || isAdmin !== true) return { allowed: false as const };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { withDispatch, withPhase4 } = await import("@/integrations/supabase/types.extra");
    const { checkDispatchSchema } = await import("@/lib/schema-preflight.server");

    const db = withDispatch(context.supabase);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: runs, error } = await db
      .from("dispatch_runs")
      .select("ok, provider, sent, failed, attempts, error_kind, error, created_at, schema_ready")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200);

    // خطأ القراءة هنا يعني «لست مديراً» غالباً؛ لا تفاصيل تُكشف.
    if (error) return { allowed: false as const };

    const schema = await checkDispatchSchema(supabaseAdmin);

    const notes = withPhase4(supabaseAdmin);
    // بريد بلاغات الحماية لا يُعدّ هنا: العدد وحده يقول لغير مسؤولها إنّ بلاغاً وصل.
    const queued = (state: "pending" | "failed") =>
      notes
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("email_state", state)
        .or(NOT_PROTECTION_MAIL);
    const { count: pending, error: pendingError } = await queued("pending");
    const { count: failedQueue, error: failedError } = await queued("failed");

    // لا تُعرض أخطاء العدّ كأصفار توحي بأن الطابور سليم.
    if (pendingError || failedError || pending === null || failedQueue === null) {
      throw new Error("تعذّر قراءة أعداد طابور الإشعارات");
    }

    const rows = runs ?? [];
    const dbErrorRuns = rows.filter((r) => r.error_kind === "database" || !r.schema_ready).length;
    const last = rows[0] ?? null;

    const alerts: string[] = [];
    if (!schema.ready) {
      alerts.push(`المخطط ناقص — التصريف موقوف حتى تُطبَّق الهجرات: ${schema.missing.join("، ")}`);
    }
    if (dbErrorRuns >= 3) {
      alerts.push(`تكرّرت أخطاء قاعدة البيانات في التصريف (${dbErrorRuns} مرة خلال 24 ساعة).`);
    }
    if ((failedQueue ?? 0) > 0) {
      alerts.push(`${failedQueue} إشعاراً استنفد محاولاته ولم يُرسل.`);
    }

    const health: DispatchHealth = {
      schema: { ready: schema.ready, missing: schema.missing },
      runs24h: rows.length,
      failedRuns24h: rows.filter((r) => !r.ok).length,
      dbErrorRuns24h: dbErrorRuns,
      sent24h: rows.reduce((a, r) => a + (r.sent ?? 0), 0),
      failedEmails24h: rows.reduce((a, r) => a + (r.failed ?? 0), 0),
      attempts24h: rows.reduce((a, r) => a + (r.attempts ?? 0), 0),
      queue: { pending: pending ?? 0, failed: failedQueue ?? 0 },
      lastRun: last
        ? {
            at: last.created_at,
            ok: last.ok,
            provider: last.provider,
            sent: last.sent ?? 0,
            failed: last.failed ?? 0,
            errorKind: last.error_kind,
            error: last.error,
          }
        : null,
      alerts,
    };

    return { allowed: true as const, health };
  });

/**
 * صحّة التشغيل — الفحوص الثمانية كما تحسبها القاعدة (`ops_health`).
 * الحساب كلّه هناك: هذه الطبقة تنقل فقط، والإدارة تُفرض في الدالة.
 */
export type OpsLevel = "ok" | "warn" | "critical";
export type OpsCheck = { key: string; level: OpsLevel; count: number; title: string };
export type OpsHealth = {
  level: OpsLevel;
  at: string;
  checks: OpsCheck[];
  last_run: { at: string; level: OpsLevel; notified: number } | null;
};

export const getOpsHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const client = context.supabase as unknown as {
      rpc: (fn: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
    const { data, error } = await client.rpc("ops_health");
    // خطأ هنا: لست مديراً، أو الهجرة لم تُطبَّق بعد.
    if (error) return { allowed: false as const, missing: /ops_health/.test(error.message) };
    return { allowed: true as const, health: data as OpsHealth };
  });
