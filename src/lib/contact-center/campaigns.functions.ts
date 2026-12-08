import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";
import {
  campaignError,
  type CampaignError,
  type CampaignOptions,
  type CampaignPreview,
  type CampaignRow,
  LIMITS,
} from "@/lib/contact-center/campaigns";

/**
 * نداءات الحملات بعميل المستخدم نفسه: القاعدة تفحص أنه مدير، والعينين، والبصمة، وتدقّق كل
 * خطوة. الإرسال نفسه ليس هنا: cc_campaigns_tick بدور الخدمة من reconcile، عبر cc_enqueue.
 */
type Out<T> = { ok: true; data: T } | { ok: false; error: CampaignError };

async function rpc<T>(
  client: unknown,
  fn: string,
  args?: Record<string, unknown>,
): Promise<Out<T>> {
  const r = await callRpc<T>(client, fn, args);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: campaignError(r.error) };
}

const uuid = /* @__PURE__ */ z.string().uuid();
const note = /* @__PURE__ */ z.string().max(1000);
const range = (r: readonly [number, number]) => z.number().min(r[0]).max(r[1]);

const draft = /* @__PURE__ */ z.object({
  id: uuid.nullable(),
  nameAr: z.string().max(120),
  nameEn: z.string().max(120),
  snapshotId: uuid,
  templateId: uuid,
  holdoutPct: range(LIMITS.holdout).int(),
  batchSize: range(LIMITS.batchSize).int(),
  batchMinutes: range(LIMITS.batchMinutes).int(),
  complaintPct: range(LIMITS.complaintPct),
  bouncePct: range(LIMITS.bouncePct),
  startsAt: z.string().datetime({ offset: true }),
});

export const listCampaigns = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rpc<CampaignRow[]>(context.supabase, "cc_campaign_list"));

export const campaignOptions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rpc<CampaignOptions>(context.supabase, "cc_campaign_options"));

export const previewCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<CampaignPreview>(context.supabase, "cc_campaign_preview", { _id: data.id }),
  );

export const saveCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => draft.parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context.supabase, "cc_campaign_save", {
      _id: data.id,
      _name_ar: data.nameAr,
      _name_en: data.nameEn,
      _snapshot: data.snapshotId,
      _template: data.templateId,
      _holdout: data.holdoutPct,
      _batch_size: data.batchSize,
      _batch_minutes: data.batchMinutes,
      _complaint_pct: data.complaintPct,
      _bounce_pct: data.bouncePct,
      _starts_at: data.startsAt,
    }),
  );

export const submitCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ config_hash: string }>(context.supabase, "cc_campaign_submit", { _id: data.id }),
  );

export const approveCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ id: uuid, hash: z.string().regex(/^[0-9a-f]{64}$/) }).parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context.supabase, "cc_campaign_approve", {
      _id: data.id,
      _hash: data.hash,
    }),
  );

const withNote = /* @__PURE__ */ z.object({ id: uuid, note });

export const returnCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => withNote.parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context.supabase, "cc_campaign_return", {
      _id: data.id,
      _note: data.note,
    }),
  );

export const pauseCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => withNote.parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context.supabase, "cc_campaign_pause", {
      _id: data.id,
      _reason: data.note,
    }),
  );

export const resumeCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => withNote.parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context.supabase, "cc_campaign_resume", {
      _id: data.id,
      _note: data.note,
    }),
  );

export const cancelCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => withNote.parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ id: string; status: string }>(context.supabase, "cc_campaign_cancel", {
      _id: data.id,
      _reason: data.note,
    }),
  );
