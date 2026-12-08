import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";
import {
  MAX_CONDITIONS,
  OPS,
  SEGMENT_PURPOSES,
  segmentError,
  type FreezeResult,
  type SegmentError,
  type SegmentPreview,
  type SegmentRow,
} from "@/lib/contact-center/segments";

/**
 * نداءات الشرائح بعميل المستخدم نفسه: القاعدة تتحقق من القواعد والنطاق وتدقّق كل خطوة.
 * لا عميل مميّز هنا، ولا يصل إلى المتصفح إلا أعداد وعينات مقنّعة.
 */
type Out<T> = { ok: true; data: T } | { ok: false; error: SegmentError };

async function rpc<T>(
  client: unknown,
  fn: string,
  args?: Record<string, unknown>,
): Promise<Out<T>> {
  const r = await callRpc<T>(client, fn, args);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: segmentError(r.error) };
}

const uuid = /* @__PURE__ */ z.string().uuid();

const condition = /* @__PURE__ */ z.object({
  attr: z.string().regex(/^[a-z_]{2,40}$/),
  op: z.enum(OPS),
  value: z.union([
    z.string().max(40),
    z.number(),
    z.boolean(),
    z.array(z.string().max(40)).max(60),
  ]),
});

const segmentInput = /* @__PURE__ */ z.object({
  id: uuid.nullable(),
  name_ar: z.string().trim().min(2).max(120),
  name_en: z.string().trim().max(120),
  purpose: z.enum(SEGMENT_PURPOSES),
  rules: z.object({
    match: z.enum(["all", "any"]),
    conditions: z.array(condition).min(1).max(MAX_CONDITIONS),
  }),
  scope: z
    .array(z.string().regex(/^[A-Z]{2}$/))
    .max(60)
    .nullable(),
});

export const listSegments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rpc<SegmentRow[]>(context.supabase, "cc_segment_list"));

export const saveSegment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => segmentInput.parse(i))
  .handler(async ({ data, context }) =>
    rpc<string>(context.supabase, "cc_segment_save", {
      _id: data.id,
      _name_ar: data.name_ar,
      _name_en: data.name_en,
      _purpose: data.purpose,
      _rules: data.rules,
      _scope: data.scope,
    }),
  );

export const previewSegment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<SegmentPreview>(context.supabase, "cc_segment_preview", { _id: data.id }),
  );

export const freezeSegment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<FreezeResult>(context.supabase, "cc_segment_freeze", { _id: data.id }),
  );

export const archiveSegment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_segment_archive", { _id: data.id }),
  );
