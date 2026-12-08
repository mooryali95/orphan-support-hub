import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";
import {
  DSR_REASON_MAX,
  analyticsError,
  type Analytics,
  type AnalyticsError,
  type DsrRow,
  type EraseResult,
} from "@/lib/contact-center/analytics";

/**
 * نداءات التحليلات والحقوق بعميل المستخدم نفسه: القاعدة تفحص المدير أو نطاق البلد، وتخفي
 * الخلايا الصغيرة، وتسجّل كل تصدير ومحو. لا عميل مميّز هنا.
 */
type Out<T> = { ok: true; data: T } | { ok: false; error: AnalyticsError };

async function rpc<T>(
  client: unknown,
  fn: string,
  args?: Record<string, unknown>,
): Promise<Out<T>> {
  const r = await callRpc<T>(client, fn, args);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: analyticsError(r.error) };
}

const uuid = /* @__PURE__ */ z.string().uuid();
const reason = /* @__PURE__ */ z.string().max(DSR_REASON_MAX);

export const getAnalytics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        country: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable(),
        days: z.number().int().min(7).max(365),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<Analytics>(context.supabase, "cc_analytics", { _country: data.country, _days: data.days }),
  );

export const listDsr = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<DsrRow[]>(context.supabase, "cc_dsr_list", { _id: data.id }),
  );

export const exportContactData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid, reason }).parse(i))
  .handler(async ({ data, context }): Promise<Out<{ exportId: string; json: string }>> => {
    // يعود نصاً جاهزاً للملف، فلا يمرّ كائن غير محدّد الشكل عبر حدود الخادم.
    const r = await rpc<{ export_id: string }>(context.supabase, "cc_dsr_export", {
      _id: data.id,
      _reason: data.reason,
    });
    if (!r.ok) return r;
    return {
      ok: true,
      data: { exportId: r.data.export_id, json: JSON.stringify(r.data, null, 2) },
    };
  });

export const eraseContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid, reason, confirm: z.literal(true) }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<EraseResult>(context.supabase, "cc_dsr_erase", {
      _id: data.id,
      _reason: data.reason,
      _confirm: data.confirm,
    }),
  );
