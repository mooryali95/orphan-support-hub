import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { HoldOverview } from "@/lib/platform-holds";
import { callRpc } from "@/lib/rpc-call";

/**
 * قفل الدفع وقفل البريد للإدارة. كلّ دالّةٍ في القاعدة تفحص `is_admin()` وتكتب
 * `platform_hold_audit`، وصاحب طلب الرفع لا يعتمده.
 */
const hold = /* @__PURE__ */ z.enum(["payments", "email"]);
const reason = /* @__PURE__ */ z.string().trim().min(5).max(500);

export const getHoldOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => callRpc<HoldOverview>(context.supabase, "admin_hold_overview"));

export const requestHoldLift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ hold, reason }).parse(input))
  .handler(({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "admin_hold_request_lift", {
      _hold: data.hold,
      _reason: data.reason,
    }),
  );

export const approveHoldLift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid(), reason }).parse(input))
  .handler(({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "admin_hold_approve_lift", {
      _request: data.id,
      _reason: data.reason,
    }),
  );

export const reapplyHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ hold, reason }).parse(input))
  .handler(({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "admin_hold_reapply", {
      _hold: data.hold,
      _reason: data.reason,
    }),
  );
