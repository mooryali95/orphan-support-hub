import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";

/**
 * تقارير المكاتب في لوحة الإدارة: القائمة بكل الحالات، والقاعدة تفحص `is_admin()`.
 * المتن والمرفقات لا تمرّ من هنا؛ النشر والإعادة عبر `reviewOfficeReport` القائمة.
 */
export type AdminOfficeReport = {
  id: string;
  office_id: string;
  office: string;
  country: string;
  title: string;
  status: "draft" | "submitted" | "published";
  period_start: string | null;
  period_end: string | null;
  created_at: string;
  published_at: string | null;
  attachments_count: number;
  /** ضيوفٌ دفعوا في دولة التقرير ولم يصلهم تذكير «أول تقرير منشور» بعد. */
  waiting_guests: number;
};

export const getOfficeReportsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ status: z.enum(["draft", "submitted", "published"]).nullable().optional() })
      .parse(input ?? {}),
  )
  .handler(({ data, context }) =>
    callRpc<AdminOfficeReport[]>(context.supabase, "admin_office_reports", {
      _status: data.status ?? null,
      _limit: 100,
    }),
  );
