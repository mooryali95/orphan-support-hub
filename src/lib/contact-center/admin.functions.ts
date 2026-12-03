import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  errorCode,
  normalizeSearch,
  type ContactCard,
  type EmailAuthRow,
  type ErrorCode,
  type ReplyResult,
  type ServiceTemplate,
  type Timeline,
} from "@/lib/contact-center/admin";

/**
 * نداءات وظيفة «التواصل» بعميل المستخدم نفسه، فالقاعدة تفحص `is_admin` أو
 * `country_can` قبل أيّ قراءة، وتعطي `not_found` نفسه للجهة في دولة أخرى وللمعدومة.
 * لا عميل مميّز هنا، ولا بريد كامل إلا ما يعيده الكشف المدقَّق.
 */
type Out<T> = { ok: true; data: T } | { ok: false; error: ErrorCode };

async function rpc<T>(
  client: unknown,
  fn: string,
  args?: Record<string, unknown>,
): Promise<Out<T>> {
  const { callRpc } = await import("@/lib/rpc-call");
  const r = await callRpc<T>(client, fn, args);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: errorCode(r.error) };
}

const uuid = z.string().uuid();

export const searchContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        email: z.string().max(254).optional(),
        country: z.string().max(2).optional(),
        kind: z.enum(["member", "guest", "lead", "partner", "past_donor"]).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<Out<ContactCard[]>> => {
    const q = normalizeSearch({
      ...(data.email !== undefined ? { email: data.email } : {}),
      ...(data.country !== undefined ? { country: data.country } : {}),
    });
    if (q.invalid) return { ok: false, error: "bad_email" };
    return rpc<ContactCard[]>(context.supabase, "cc_contact_search", {
      _email: q.email,
      _country: q.country,
      _kind: data.kind ?? null,
      _limit: 50,
    });
  });

export const getContactTimeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: uuid }).parse(input))
  .handler(async ({ data, context }) =>
    rpc<Timeline>(context.supabase, "cc_contact_timeline", { _id: data.id, _limit: 100 }),
  );

export const addContactNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: uuid, body: z.string().min(1).max(2000) }).parse(input),
  )
  .handler(async ({ data, context }) =>
    rpc<number>(context.supabase, "cc_note_add", { _id: data.id, _body: data.body }),
  );

export const listServiceTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    rpc<ServiceTemplate[]>(context.supabase, "cc_service_templates_list"),
  );

export const sendContactReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: uuid, template: z.string().regex(/^[a-z_]{3,40}$/) }).parse(input),
  )
  .handler(async ({ data, context }) =>
    rpc<ReplyResult>(context.supabase, "cc_reply_send", { _id: data.id, _template: data.template }),
  );

export const revealContactEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: uuid, reason: z.string().min(5).max(300) }).parse(input),
  )
  .handler(async ({ data, context }) =>
    rpc<string>(context.supabase, "cc_contact_reveal", { _id: data.id, _reason: data.reason }),
  );

export const getEmailAuthChecks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    rpc<EmailAuthRow[]>(context.supabase, "admin_email_auth_overview"),
  );

export const setEmailAuthCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        record: z.enum(["spf", "dkim", "dmarc"]),
        domain: z.string().min(3).max(253),
        state: z.enum(["confirmed", "revoked"]),
        note: z.string().min(5).max(500),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) =>
    rpc<number>(context.supabase, "admin_email_auth_set", {
      _record: data.record,
      _domain: data.domain,
      _state: data.state,
      _note: data.note,
    }),
  );
