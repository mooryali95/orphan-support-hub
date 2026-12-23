import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FxQuote } from "@/lib/fx-display";
import { callRpc, untypedRpc } from "@/lib/rpc-call";

/**
 * أسعار الصرف لعرض المبلغ بعملة بلد الكافل. القراءة العامة أحدث سعرٍ للزوج فقط
 * (`public_fx_quote`)، والكتابة للمشرف عبر دوالٍّ تفحص `is_admin()` وتكتب التدقيق.
 */
const cur = /* @__PURE__ */ z.string().regex(/^[A-Z]{3}$/);

export const getFxQuote = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ from: cur, to: cur }).parse(input))
  .handler(async ({ data }): Promise<FxQuote | null> => {
    const { publicClient } = await import("@/lib/protection.functions");
    const res = await untypedRpc(publicClient()).rpc("public_fx_quote", {
      _from: data.from,
      _to: data.to,
    });
    if (res.error || !res.data) return null;
    const q = res.data as FxQuote;
    return { ...q, rate: q.rate == null ? null : Number(q.rate) };
  });

export type AdminFxRate = {
  base: string;
  quote: string;
  rate: number;
  as_of: string;
  source: string;
  indicative: boolean;
  updated_at: string;
  updated_by: string | null;
  /** من كتبه، باسمه وبريده المقنّع. */
  writer?: string | null;
  fresh: boolean;
  /** صفٌّ زرعته الهجرات مثالاً (مصدره seed:)، لا يُحسب سعراً حقيقياً. */
  seed?: boolean;
};
export type AdminFxOverview = { max_age_days: number; rates: AdminFxRate[] };

export const getFxAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => callRpc<AdminFxOverview>(context.supabase, "admin_fx_overview"));

export const setFxRate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        base: cur,
        quote: cur,
        rate: z.number().positive().max(1_000_000),
        asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        source: z.string().trim().min(2).max(200),
      })
      .refine((v) => v.base !== v.quote)
      .parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<string>(context.supabase, "admin_set_fx_rate", {
      _base: data.base,
      _quote: data.quote,
      _rate: data.rate,
      _as_of: data.asOf,
      _source: data.source,
      _indicative: false,
    }),
  );

export const setFxMaxAge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ days: z.number().int().min(1).max(90) }).parse(input))
  .handler(({ data, context }) =>
    callRpc<number>(context.supabase, "admin_set_fx_max_age", { _days: data.days }),
  );
