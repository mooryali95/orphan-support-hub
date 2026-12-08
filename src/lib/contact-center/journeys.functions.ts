import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";
import {
  AUTHOR_TRIGGERS,
  MAX_STEPS,
  MAX_WAIT_HOURS,
  journeyError,
  type JourneyError,
  type JourneyRow,
} from "@/lib/contact-center/journeys";

/**
 * نداءات الرحلات بعميل المستخدم نفسه: القاعدة تفحص أنه مدير، والعينين، والقوالب المعتمدة،
 * وتدقّق كل خطوة. لا عميل مميّز هنا.
 */
type Out<T> = { ok: true; data: T } | { ok: false; error: JourneyError };

async function rpc<T>(
  client: unknown,
  fn: string,
  args?: Record<string, unknown>,
): Promise<Out<T>> {
  const r = await callRpc<T>(client, fn, args);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: journeyError(r.error) };
}

const uuid = /* @__PURE__ */ z.string().uuid();

const draft = /* @__PURE__ */ z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{2,40}$/),
  trigger: z.enum(AUTHOR_TRIGGERS),
  nameAr: z.string().max(120),
  nameEn: z.string().max(120),
  steps: z
    .array(
      z.object({
        key: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
        wait_hours: z.number().int().min(0).max(MAX_WAIT_HOURS),
        template_key: z.string().regex(/^[a-z][a-z0-9_]{2,40}$/),
      }),
    )
    .min(1)
    .max(MAX_STEPS),
});

export const listJourneys = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rpc<JourneyRow[]>(context.supabase, "cc_journey_list"));

export const saveJourney = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => draft.parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ id: string; version: number }>(context.supabase, "cc_journey_save", {
      _key: data.key,
      _trigger: data.trigger,
      _name_ar: data.nameAr,
      _name_en: data.nameEn,
      _steps: data.steps,
    }),
  );

export const submitJourney = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ content_hash: string }>(context.supabase, "cc_journey_submit", { _id: data.id }),
  );

export const approveJourney = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({ id: uuid, hash: z.string().regex(/^[0-9a-f]{64}$/), ethicsAck: z.literal(true) })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_journey_approve", {
      _id: data.id,
      _hash: data.hash,
      _ethics_ack: data.ethicsAck,
    }),
  );

export const returnJourney = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ id: uuid, note: z.string().trim().min(3).max(1000) }).parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_journey_return", { _id: data.id, _note: data.note }),
  );
