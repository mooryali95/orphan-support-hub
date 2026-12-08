import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";
import {
  TEMPLATE_LEVELS,
  TEMPLATE_PURPOSES,
  templateError,
  type TemplateError,
  type TemplateRow,
} from "@/lib/contact-center/templates";

/**
 * نداءات قوالب الحملات بعميل المستخدم نفسه: القاعدة تفحص أنه مدير، والمتغيرات، والنبرة،
 * والعينين، وتدقّق كل خطوة. لا عميل مميّز هنا.
 */
type Out<T> = { ok: true; data: T } | { ok: false; error: TemplateError };

async function rpc<T>(
  client: unknown,
  fn: string,
  args?: Record<string, unknown>,
): Promise<Out<T>> {
  const r = await callRpc<T>(client, fn, args);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: templateError(r.error) };
}

const uuid = /* @__PURE__ */ z.string().uuid();

const draft = /* @__PURE__ */ z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{2,40}$/),
  purpose: z.enum(TEMPLATE_PURPOSES),
  minLevel: z.enum(TEMPLATE_LEVELS),
  vars: z.array(z.string().regex(/^[a-zA-Z]{2,30}$/)).max(12),
  subjectAr: z.string().max(200),
  bodyAr: z.string().max(8000),
  subjectEn: z.string().max(200),
  bodyEn: z.string().max(8000),
});

export const listTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rpc<TemplateRow[]>(context.supabase, "cc_template_list"));

export const saveTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => draft.parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ id: string; version: number }>(context.supabase, "cc_template_save", {
      _key: data.key,
      _purpose: data.purpose,
      _min_level: data.minLevel,
      _vars: data.vars,
      _subject_ar: data.subjectAr,
      _body_ar: data.bodyAr,
      _subject_en: data.subjectEn,
      _body_en: data.bodyEn,
    }),
  );

export const submitTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<{ content_hash: string }>(context.supabase, "cc_template_submit", { _id: data.id }),
  );

export const approveTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({ id: uuid, hash: z.string().regex(/^[0-9a-f]{64}$/), ethicsAck: z.literal(true) })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_template_approve", {
      _id: data.id,
      _hash: data.hash,
      _ethics_ack: data.ethicsAck,
    }),
  );

export const returnTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ id: uuid, note: z.string().trim().min(3).max(1000) }).parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_template_return", { _id: data.id, _note: data.note }),
  );
