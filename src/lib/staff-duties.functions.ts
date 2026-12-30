import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { approvalNeedsAal2 } from "@/lib/session-aal";
import {
  CLOSE_REASONS,
  ESCALATION_TARGETS,
  type AccountLines,
  type AccountOverview,
  type DutyHolder,
  type DutyRequest,
  type PaymentRow,
  type ProtectionBoard,
  type ProtectionLogRow,
  type ReportDetail,
} from "@/lib/staff-duties";
import { callTransfer, type TransferResult } from "@/lib/transfers.functions";

/**
 * خادم الدورين المستقلّين (20261230500000). كلّ إذنٍ في القاعدة: هنا شكل المدخل وحده، والجلسة الضعيفة تُردّ قبل
 * النداء. ولا عميل خدمةٍ هنا: كلّ قراءةٍ بحساب صاحبها.
 */
type Ctx = { supabase: unknown; claims: unknown };
async function call<T>(
  ctx: Ctx,
  fn: string,
  args?: Record<string, unknown>,
): Promise<TransferResult<T>> {
  const weak = approvalNeedsAal2(ctx.claims);
  if (weak) return { ok: false, missing: false, error: weak.error, more: {} };
  return callTransfer<T>(ctx.supabase, fn, args);
}

const id = z.string().uuid();
const note = z.string().trim().max(2000);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const parse =
  <S extends z.ZodTypeAny>(schema: S) =>
  (i: unknown): z.infer<S> =>
    schema.parse(i) as z.infer<S>;
type Done = { ok: true };

/* ── مسؤول الحماية ──────────────────────────────────────────────────── */

export const getProtectionBoard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => call<ProtectionBoard>(context, "protection_reports"));

export const getProtectionLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TransferResult<ProtectionLogRow[]>> => {
    const res = await call<{ log: ProtectionLogRow[] }>(context, "protection_log");
    return res.ok ? { ok: true, data: res.data.log } : res;
  });

/** POST لا GET: كلّ فتحٍ يُكتب في سجلّ الحماية. */
export const openProtectionReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id })))
  .handler(({ data, context }) =>
    call<ReportDetail>(context, "protection_report_open", { _id: data.id }),
  );

export const stepProtectionReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.discriminatedUnion("step", [
        z.object({ step: z.literal("link"), id, code: z.string().trim().min(1).max(60) }),
        z.object({ step: z.literal("follow"), id }),
        z.object({
          step: z.literal("escalate"),
          id,
          to: z.enum(ESCALATION_TARGETS),
          reference: z.string().trim().max(200),
          note,
        }),
        z.object({ step: z.literal("close"), id, reason: z.enum(CLOSE_REASONS) }),
        z.object({ step: z.literal("freeze"), id, note }),
        z.object({ step: z.literal("unfreeze"), id, note }),
      ]),
    ),
  )
  .handler(({ data, context }) => {
    const _id = data.id;
    switch (data.step) {
      case "link":
        return call<Done>(context, "protection_report_child", { _id, _code: data.code });
      case "follow":
        return call<Done>(context, "protection_report_follow", { _id });
      case "escalate":
        return call<Done>(context, "protection_report_escalate", {
          _id,
          _to: data.to,
          _reference: data.reference || null,
          _note: data.note,
        });
      case "close":
        return call<Done>(context, "protection_report_close", { _id, _reason: data.reason });
      case "freeze":
        return call<Done>(context, "protection_child_freeze", { _id, _note: data.note });
      case "unfreeze":
        return call<Done>(context, "protection_child_unfreeze", { _id, _note: data.note });
    }
  });

/* ── المحاسب ────────────────────────────────────────────────────────── */

export const getAccountOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ month })))
  .handler(({ data, context }) =>
    call<AccountOverview>(context, "accountant_overview", { _month: `${data.month}-01` }),
  );

export const getAccountLines = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ org: id, currency: z.string().regex(/^[A-Z]{3}$/) })))
  .handler(({ data, context }) =>
    call<AccountLines>(context, "accountant_transfer", {
      _org: data.org,
      _currency: data.currency,
    }),
  );

/** POST: كلّ تنزيلٍ يُكتب في سجلّ التحويل باسم من طلبه. */
export const exportAccountMonth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ month })))
  .handler(async ({ data, context }): Promise<TransferResult<PaymentRow[]>> => {
    const res = await call<{ rows: PaymentRow[] }>(context, "accountant_export", {
      _month: `${data.month}-01`,
    });
    return res.ok ? { ok: true, data: res.data.rows } : res;
  });

export const recordAccountRefund = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.object({
        id,
        returnedOn: z.string().date(),
        reference: z.string().trim().max(200),
        note: z.string().trim().max(500),
        amount: z.number().positive().finite(),
      }),
    ),
  )
  .handler(({ data, context }) =>
    call<Done>(context, "accountant_refund_record", {
      _issue: data.id,
      _returned_on: data.returnedOn,
      _reference: data.reference,
      _note: data.note,
      _amount: data.amount,
    }),
  );

/* ── التكليف (الإدارة) ──────────────────────────────────────────────── */

export const getStaffDuties = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    call<{ holders: DutyHolder[]; requests: DutyRequest[] }>(context, "admin_staff_duties"),
  );

export const askStaffDuty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    parse(
      z.object({
        email: z.string().trim().max(254),
        duty: z.enum(["protection", "accountant"]),
        grant: z.boolean(),
        reason: z.string().trim().max(500),
      }),
    ),
  )
  .handler(({ data, context }) =>
    call<{ state: "asked" | "done" }>(context, "admin_staff_duty_ask", {
      _email: data.email,
      _duty: data.duty,
      _grant: data.grant,
      _reason: data.reason,
    }),
  );

export const decideStaffDuty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(parse(z.object({ id, approve: z.boolean(), reason: z.string().trim().max(500) })))
  .handler(({ data, context }) =>
    call<{ state: "approved" | "rejected" | "withdrawn" }>(context, "admin_staff_duty_decide", {
      _request: data.id,
      _approve: data.approve,
      _note: data.reason,
    }),
  );
