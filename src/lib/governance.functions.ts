import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUDIT_ACTION, type AuditPage, type SourcePreview } from "@/lib/governance";
import { callRpc, untypedRpc, type RpcResult } from "@/lib/rpc-call";

/**
 * الحوكمة على الخادم: محاكاة وضع المكتب، وصفحات `audit_log`.
 *
 * حارسان: الخادم يسأل `is_admin` بعميل المستخدم قبل النداء فيرفض مبكراً، والقاعدة
 * تفحص `is_admin()` داخل كلّ دالّة فلا يُتجاوز بنداءٍ مباشر.
 */

async function isAdmin(client: unknown): Promise<boolean> {
  const { data, error } = await untypedRpc(client).rpc("is_admin");
  return !error && data === true;
}

const refused = { ok: false as const, missing: false, error: "admin_only" };
const slug = /* @__PURE__ */ z.string().regex(/^[a-z_]{2,60}$/);

export const previewCountrySource = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        country: z.string().regex(/^[A-Z]{2}$/),
        mode: z.enum(["none", "shadow", "active"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<RpcResult<SourcePreview>> => {
    if (!(await isAdmin(context.supabase))) return refused;
    return callRpc<SourcePreview>(context.supabase, "admin_country_source_preview", {
      _country: data.country,
      _mode: data.mode,
    });
  });

export const getAuditLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        action: z.string().regex(AUDIT_ACTION).nullable(),
        entity: slug.nullable(),
        country: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable(),
        since: z.string().datetime().nullable(),
        beforeAt: z.string().max(40).nullable(),
        beforeId: z.string().uuid().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<RpcResult<AuditPage>> => {
    if (!(await isAdmin(context.supabase))) return refused;
    return callRpc<AuditPage>(context.supabase, "admin_audit_log", {
      _action: data.action,
      _entity: data.entity,
      _country: data.country,
      _since: data.since,
      _before_at: data.beforeAt,
      _before_id: data.beforeId,
      _limit: 40,
    });
  });
