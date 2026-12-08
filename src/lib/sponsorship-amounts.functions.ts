import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";
import { NO_AMOUNTS, parsePublished, type AmountOverview } from "@/lib/sponsorship-amounts";

/**
 * مبلغ الكفالة الشهرية: قراءةٌ عامة للساري، ولوحة الإدارة. كلّ دالّةٍ في القاعدة تفحص
 * `is_admin()` وتطلب aal2 للكتابة وتسجّل في `sponsorship_amount_audit`، والنشر بعينين.
 */

/** الساري لدولة الطفل وإلا DEFAULT؛ تعذّر القراءة = لا منشور (السلوك القديم). */
export const getSponsorshipAmount = createServerFn({ method: "GET" })
  .validator((input: unknown) =>
    z.object({ country: z.string().trim().max(8).nullable() }).parse(input),
  )
  .handler(async ({ data }) => {
    if (!data.country) return NO_AMOUNTS;
    const { publicClient } = await import("@/lib/protection.functions");
    const res = await callRpc<unknown>(publicClient(), "public_sponsorship_amount", {
      _country: data.country,
    });
    return res.ok ? parsePublished(res.data) : NO_AMOUNTS;
  });

export const getAmountOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    callRpc<AmountOverview>(context.supabase, "admin_sponsorship_amount_overview"),
  );

const scope = /* @__PURE__ */ z
  .string()
  .trim()
  .regex(/^(DEFAULT|[A-Z]{2})$/);
const currency = /* @__PURE__ */ z
  .string()
  .trim()
  .regex(/^[A-Z]{3}$/);
const amount = /* @__PURE__ */ z.number().int().min(5).max(100000);
const date = /* @__PURE__ */ z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable();
const note = /* @__PURE__ */ z.string().trim().max(500).nullable();
const reason = /* @__PURE__ */ z.string().trim().min(3).max(500);
const mode = /* @__PURE__ */ z.enum(["minimum", "fixed"]).default("minimum");

export const draftAmount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ scope, currency, amount, effectiveFrom: date, note, mode }).parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<string>(context.supabase, "admin_sponsorship_amount_draft", {
      _scope: data.scope,
      _currency: data.currency,
      _amount: data.amount,
      _effective_from: data.effectiveFrom,
      _note: data.note,
      _mode: data.mode,
    }),
  );

export const editAmount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ id: z.string().uuid(), amount, effectiveFrom: date, note, mode }).parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<null>(context.supabase, "admin_sponsorship_amount_edit", {
      _id: data.id,
      _amount: data.amount,
      _effective_from: data.effectiveFrom,
      _note: data.note,
      _mode: data.mode,
    }),
  );

export const submitAmount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(({ data, context }) =>
    callRpc<null>(context.supabase, "admin_sponsorship_amount_submit", { _id: data.id }),
  );

export const publishAmount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid(), reason }).parse(input))
  .handler(({ data, context }) =>
    callRpc<null>(context.supabase, "admin_sponsorship_amount_publish", {
      _id: data.id,
      _reason: data.reason,
    }),
  );

export const retireAmount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid(), reason }).parse(input))
  .handler(({ data, context }) =>
    callRpc<number>(context.supabase, "admin_sponsorship_amount_retire", {
      _id: data.id,
      _reason: data.reason,
    }),
  );
