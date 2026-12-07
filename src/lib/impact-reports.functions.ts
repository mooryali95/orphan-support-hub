import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PublishedReport } from "@/lib/impact-constellation";
import { callRpc } from "@/lib/rpc-call";

type Row = { code: string; name_ar: string | null; name_local: string | null; month: string };

/**
 * K7: أشهر نشر تقارير المكاتب في دول الكافل نفسه (`my_office_report_months`، بجلسته). رمز
 * الدولة وأسماؤها والشهر فقط: لا نصّ ولا مرفقات ولا بيانات طفل. أيّ خطأ يعني «لا هالة».
 */
export const getMyReportMonths = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  // the trial's sample reads the star countries; the server never does: it reads the caller's own
  .inputValidator((input: unknown) =>
    z
      .object({ countries: z.array(z.string().max(80)).max(50).optional() })
      .optional()
      .parse(input),
  )
  .handler(async ({ context }) => {
    const res = await callRpc<Row[]>(context.supabase, "my_office_report_months");
    if (!res.ok) return { ok: false as const, reports: [] as PublishedReport[] };
    const reports: PublishedReport[] = (res.data ?? []).map((r) => ({
      code: r.code,
      names: [r.name_ar, r.name_local].filter((n): n is string => !!n),
      month: r.month,
    }));
    return { ok: true as const, reports };
  });
