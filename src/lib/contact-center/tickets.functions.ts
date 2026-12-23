import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { callRpc } from "@/lib/rpc-call";
import {
  CLOSE_REASONS,
  ESCALATION_TARGETS,
  FLAG_REASON_MAX,
  FLAG_REASON_MIN,
  PRIORITIES,
  SETTABLE_STATUSES,
  TICKET_VIEWS,
  ticketError,
  REPLY_MAX,
  type ContactTicket,
  type OfficerCandidates,
  type OfficerRow,
  type ReplyResult,
  type SavedReply,
  type TicketDetail,
  type TicketError,
  type TicketRow,
} from "@/lib/contact-center/tickets";

/**
 * نداءات سير التذاكر بعميل المستخدم نفسه: القاعدة تفحص النطاق قبل أيّ قراءة،
 * وطابور حماية الطفل لمسؤول الحماية وحده. لا عميل مميّز هنا.
 */
type Out<T> = { ok: true; data: T } | { ok: false; error: TicketError };

async function rpc<T>(
  client: unknown,
  fn: string,
  args?: Record<string, unknown>,
): Promise<Out<T>> {
  const r = await callRpc<T>(client, fn, args);
  return r.ok ? { ok: true, data: r.data } : { ok: false, error: ticketError(r.error) };
}

const uuid = /* @__PURE__ */ z.string().uuid();

export const listTickets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ view: z.enum(TICKET_VIEWS) }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<TicketRow[]>(context.supabase, "cc_ticket_list", { _view: data.view, _limit: 100 }),
  );

export const getTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<TicketDetail>(context.supabase, "cc_ticket_get", { _id: data.id }),
  );

export const assignTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ id: uuid, assignee: z.union([uuid, z.literal("me")]).nullable() }).parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_ticket_assign", {
      _id: data.id,
      _assignee: data.assignee === "me" ? context.userId : data.assignee,
    }),
  );

export const setTicketStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid, status: z.enum(SETTABLE_STATUSES) }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_ticket_set_status", { _id: data.id, _status: data.status }),
  );

export const setTicketPriority = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid, priority: z.enum(PRIORITIES) }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_ticket_set_priority", {
      _id: data.id,
      _priority: data.priority,
    }),
  );

export const addTicketNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ id: uuid, body: z.string().trim().min(1).max(2000) }).parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<string>(context.supabase, "cc_ticket_note", { _id: data.id, _body: data.body }),
  );

export const mergeTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ source: uuid, target: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_ticket_merge", { _source: data.source, _target: data.target }),
  );

export const closeTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid, reason: z.enum(CLOSE_REASONS) }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_ticket_close", { _id: data.id, _reason: data.reason }),
  );

export const escalateSafeguarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        id: uuid,
        to: z.enum(ESCALATION_TARGETS),
        reference: z.string().trim().max(200).optional(),
        note: z.string().trim().min(10).max(2000),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<number>(context.supabase, "cc_safeguarding_escalate", {
      _id: data.id,
      _to: data.to,
      _reference: data.reference ?? null,
      _note: data.note,
    }),
  );

export const settleErasure = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        id: uuid,
        purge: z.boolean(),
        reason: z.string().trim().min(FLAG_REASON_MIN).max(FLAG_REASON_MAX),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_safeguarding_erasure_settle", {
      _ticket: data.id,
      _purge: data.purge,
      _reason: data.reason,
    }),
  );

export const amSafeguardingOfficer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rpc<boolean>(context.supabase, "cc_is_safeguarding_officer"));

export const listSafeguardingOfficers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    rpc<OfficerRow[]>(context.supabase, "admin_safeguarding_officers"),
  );

export const listOfficerCandidates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    rpc<OfficerCandidates>(context.supabase, "admin_safeguarding_candidates"),
  );

export const setSafeguardingOfficer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({ user: uuid, grant: z.boolean(), reason: z.string().trim().min(5).max(500) })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<"done" | "asked">(context.supabase, "admin_safeguarding_officer_set", {
      _user: data.user,
      _grant: data.grant,
      _reason: data.reason,
    }),
  );

export const decideSafeguardingOfficer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({ id: uuid, approve: z.boolean(), reason: z.string().trim().min(5).max(500) })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<"approved" | "rejected" | "withdrawn">(
      context.supabase,
      "admin_safeguarding_officer_decide",
      { _request: data.id, _approve: data.approve, _reason: data.reason },
    ),
  );

export const replyTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .union([
        z.object({ id: uuid, template: z.string().regex(/^[a-z_]{3,40}$/) }),
        z.object({
          id: uuid,
          body: z
            .string()
            .trim()
            .min(1)
            .max(REPLY_MAX)
            .refine((s) => !s.includes("{{")),
        }),
      ])
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<ReplyResult>(context.supabase, "cc_ticket_reply", {
      _id: data.id,
      _template: "template" in data ? data.template : null,
      _body: "body" in data ? data.body : null,
    }),
  );

export const listContactTickets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<ContactTicket[]>(context.supabase, "cc_contact_tickets", { _id: data.id }),
  );

export const listSavedReplies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => rpc<SavedReply[]>(context.supabase, "cc_saved_reply_list"));

export const saveSavedReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        id: uuid.nullable(),
        title: z.string().trim().min(2).max(80),
        body_ar: z.string().trim().min(1).max(REPLY_MAX),
        body_en: z.string().trim().max(REPLY_MAX).nullable(),
        country: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<string>(context.supabase, "cc_saved_reply_save", {
      _id: data.id,
      _title: data.title,
      _body_ar: data.body_ar,
      _body_en: data.body_en,
      _country: data.country,
    }),
  );

export const archiveSavedReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ id: uuid }).parse(i))
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_saved_reply_archive", { _id: data.id }),
  );

export const flagSafeguarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({ id: uuid, reason: z.string().trim().min(FLAG_REASON_MIN).max(FLAG_REASON_MAX) })
      .parse(i),
  )
  .handler(async ({ data, context }) =>
    rpc<null>(context.supabase, "cc_ticket_flag_safeguarding", {
      _id: data.id,
      _reason: data.reason,
    }),
  );
