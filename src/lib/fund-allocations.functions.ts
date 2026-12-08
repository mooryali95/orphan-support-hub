import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  IMPORT_MAX_BYTES,
  parseImportCsv,
  reportToCsv,
  type ParseError,
  type ReportRow,
} from "@/lib/fund-import";
import { FUND_METHODS, parseAllocations, type FundAllocation } from "@/lib/fund-levels";
import { callRpc, type RpcResult } from "@/lib/rpc-call";
import { approvalNeedsAal2 } from "@/lib/session-aal";

/**
 * سجلّ التخصيص (20261228119000): فريق الدولة أو المشرف يسجّل مسوّدة، ومشرفٌ آخر يعتمدها
 * بجلسة aal2 وسبب، والمتبرّع يرى المعتمد وحده. كلّ دالّةٍ في القاعدة تفحص المستدعي بنفسها؛
 * هنا يُرفض الاعتماد بجلسةٍ ضعيفة قبل النداء.
 */

const country = /* @__PURE__ */ z.string().regex(/^[A-Z]{2}$/);

/** «أين ذهب دعمك»: صرف ما دعمه المستدعي وحده، المعتمد، سطراً سطراً. */
export const getMyFundAllocations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean; items: FundAllocation[] }> => {
    const res = await callRpc<unknown>(context.supabase, "my_fund_allocations");
    return res.ok ? { ok: true, items: parseAllocations(res.data) } : { ok: false, items: [] };
  });

export type AdminAllocation = FundAllocation & {
  /** free text as recorded: admin views only, never donors (owner decision 8 Dec 2026) */
  description: string;
  source_ref: string;
  evidence_ref: string | null;
  status: "draft" | "approved";
  recorded_by: string | null;
  recorded_by_me: boolean;
  recorded_at: string;
};

export type FundSource = {
  kind: "pledge" | "guest_support";
  id: string;
  ref: string;
  level: string;
  region: string | null;
  office_id: string | null;
  office: string | null;
  currency: string;
  amount: number;
  remaining: number;
};

export const adminFundAllocations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ status: z.enum(["draft", "approved"]) }).parse(input))
  .handler(({ data, context }) =>
    callRpc<{ items: AdminAllocation[] }>(context.supabase, "admin_fund_allocations_list", {
      _status: data.status,
    }),
  );

export const adminFundSources = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ country }).parse(input))
  .handler(({ data, context }) =>
    callRpc<{ items: FundSource[] }>(context.supabase, "admin_fund_sources", {
      _country: data.country,
    }),
  );

export const recordFundAllocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        sourceKind: z.enum(["pledge", "guest_support"]),
        sourceId: z.string().uuid(),
        country,
        region: z.string().trim().max(120).nullable(),
        office: z.string().uuid().nullable(),
        place: z.string().trim().min(2).max(200),
        method: z.enum(FUND_METHODS),
        description: z.string().trim().min(3).max(500),
        amount: z.number().positive().max(10_000_000),
        currency: z.string().regex(/^[A-Z]{3}$/),
        spentOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        evidence: z.string().trim().max(200).nullable(),
      })
      .parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<{ id: string }>(context.supabase, "admin_fund_allocation_record", {
      _source_kind: data.sourceKind,
      _source_id: data.sourceId,
      _country: data.country,
      _region: data.region,
      _office: data.office,
      _orphan: null,
      _place_label: data.place,
      _method: data.method,
      _description: data.description,
      _amount: data.amount,
      _currency: data.currency,
      _spent_on: data.spentOn,
      _evidence_ref: data.evidence,
    }),
  );

const decision = /* @__PURE__ */ z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(3).max(500),
});

export const approveFundAllocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => decision.parse(input))
  .handler(
    async ({ data, context }): Promise<RpcResult<null>> =>
      approvalNeedsAal2(context.claims) ??
      callRpc<null>(context.supabase, "admin_fund_allocation_approve", {
        _id: data.id,
        _reason: data.reason,
      }),
  );

export const voidFundAllocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => decision.parse(input))
  .handler(
    async ({ data, context }): Promise<RpcResult<null>> =>
      approvalNeedsAal2(context.claims) ??
      callRpc<null>(context.supabase, "admin_fund_allocation_void", {
        _id: data.id,
        _reason: data.reason,
      }),
  );

// ── الاستيراد من كشوف المكاتب والتقرير (20261228121000) ─────────────────
export type ImportRowResult = {
  row: number;
  code: string;
  id: string | null;
  available?: number | null;
};
export type ImportOutcome = {
  batch: string | null;
  dry: boolean;
  replay: boolean;
  created: number;
  /** أخطاء الفحص في الخادم قبل القاعدة، بأرقام صفوف الملفّ. */
  parseErrors: ParseError[];
  /** نتائج القاعدة بأرقام صفوف الملفّ. */
  rows: ImportRowResult[];
};

/** يفحص الكشف في الخادم ثم يمرّره للقاعدة: معاينةً (`dry`) أو مسوّداتٍ. */
export const importFundAllocations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ country, csv: z.string().max(IMPORT_MAX_BYTES), dry: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<RpcResult<ImportOutcome>> => {
    const parsed = parseImportCsv(data.csv);
    if (!parsed.ok) return { ok: false, missing: false, error: parsed.code };
    const bad = new Set(parsed.errors.map((e) => e.row));
    const fileRow: number[] = [];
    for (let n = 1; n <= parsed.rows.length + parsed.errors.length; n++)
      if (!bad.has(n)) fileRow.push(n);
    const base = { dry: data.dry, parseErrors: parsed.errors };
    if (parsed.rows.length === 0)
      return { ok: true, data: { ...base, batch: null, replay: false, created: 0, rows: [] } };
    const res = await callRpc<{
      batch: string;
      replay: boolean;
      created: number;
      rows: ImportRowResult[];
    }>(context.supabase, "admin_fund_allocation_import", {
      _country: data.country,
      _rows: parsed.rows,
      _dry: data.dry,
    });
    if (!res.ok) return res;
    return {
      ok: true,
      data: {
        ...base,
        batch: res.data.batch,
        replay: res.data.replay,
        created: res.data.created,
        rows: res.data.rows.map((r) => ({ ...r, row: fileRow[r.row - 1] ?? r.row })),
      },
    };
  });

const reportScope = z.object({ country: country.nullable() });

export const getFundReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => reportScope.parse(input))
  .handler(({ data, context }) =>
    callRpc<{ items: ReportRow[] }>(context.supabase, "fund_allocation_report", {
      _country: data.country,
    }),
  );

/** التصدير للمشرف وحده (aal2)، ويُسجَّل في القاعدة قبل أن يُعاد. */
export const exportFundReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => reportScope.parse(input))
  .handler(async ({ data, context }): Promise<RpcResult<string>> => {
    const res = await callRpc<{ items: ReportRow[] }>(
      context.supabase,
      "admin_fund_allocation_report_export",
      { _country: data.country },
    );
    return res.ok ? { ok: true, data: reportToCsv(res.data.items) } : res;
  });
