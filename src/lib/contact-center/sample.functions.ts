import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";
import {
  SAMPLE_REASON_MAX,
  sampleError,
  type SampleError,
  type SampleState,
} from "@/lib/contact-center/sample";

/** بعميل المستخدم نفسه: القاعدة تفحص `is_admin` وتسجّل كل وسم. لا عميل مميّز هنا. */
type Out<T> = { ok: true; data: T } | { ok: false; error: SampleError };

async function rpc<T>(client: unknown, fn: string, args: Record<string, unknown>): Promise<Out<T>> {
  const r = await callRpc<T>(client, fn, args);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: sampleError(r.error) };
}

const uuid = /* @__PURE__ */ z.string().uuid();

export const getSampleState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<SampleState>(context.supabase, "cc_contact_sample_state", { _contact: data.id }),
  );

export const markSample = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ id: uuid, sample: z.boolean(), reason: z.string().max(SAMPLE_REASON_MAX) }).parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_contact_mark_sample", {
      _contact: data.id,
      _sample: data.sample,
      _reason: data.reason.trim(),
    }),
  );
