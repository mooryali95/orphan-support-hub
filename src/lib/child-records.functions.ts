import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";

/**
 * مساحة «الأطفال»: قراءةٌ فقط. كلّ دالّةٍ في القاعدة تفحص نطاقها بنفسها (`country_can`)،
 * وملخّص سجلّ الاطّلاع للمشرف بجلسة aal2 أو لمشرف الدولة وحدهما (20261228111000).
 */

export type ChildRow = {
  id: string;
  code: string;
  name: string;
  country: string | null;
  status: string;
  level: "two_sources" | "primary_source" | "under_review";
  trust: string | null;
  need: number;
  funded: number;
  currency: string | null;
  sponsors: number;
  open_conflicts: number;
};

export type ChildOverview = {
  id: string;
  code: string;
  name: string;
  country: string | null;
  status: string;
  currency: string | null;
  need: number;
  funded: number;
  /** كفالاتٌ جارية بعملةٍ لا سعر لها إلى عملة حاجته: خارج المموَّل. */
  funded_other: { currency: string; amount: number }[];
  org: string | null;
  verification: { level: string; accepts: boolean; verified_month: string | null } | null;
  trust: string | null;
  accepts: boolean;
  documents: { documents: number; verified_documents: number } & Record<string, boolean | number>;
  needs: { category: string; title: string; amount: number }[];
  sponsorships: Record<string, number>;
  open_conflicts: number;
  updates: {
    id: string;
    kind: string;
    status: string;
    caption: string;
    created_at: string;
    reviewed_at: string | null;
  }[];
};

export type AccessSummary = {
  total: number;
  distinct_viewers: number;
  distinct_24h: number;
  threshold: number;
  alert: boolean;
  by_kind: Record<string, { views: number; viewers: number }>;
  recent: { viewer: string | null; kind: string; at: string }[];
};

const code2 = /* @__PURE__ */ z.string().regex(/^[A-Z]{2}$/);

export const searchChildren = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        q: z.string().max(80).optional(),
        country: code2.nullable().optional(),
        status: z
          .string()
          .regex(/^[a-z_]{2,20}$/)
          .nullable()
          .optional(),
        level: z.enum(["two_sources", "primary_source", "under_review"]).nullable().optional(),
        offset: z.number().int().min(0).max(100000).optional(),
      })
      .parse(i),
  )
  .handler(({ data, context }) =>
    callRpc<{ total: number; rows: ChildRow[] }>(context.supabase, "admin_children_search", {
      _q: data.q ?? null,
      _country: data.country ?? null,
      _status: data.status ?? null,
      _level: data.level ?? null,
      _limit: 50,
      _offset: data.offset ?? 0,
    }),
  );

export const getChildOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(({ data, context }) =>
    callRpc<ChildOverview>(context.supabase, "admin_child_overview", { _orphan: data.id }),
  );

export const getChildAccessSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(({ data, context }) =>
    callRpc<AccessSummary>(context.supabase, "child_access_summary", { _orphan: data.id }),
  );
