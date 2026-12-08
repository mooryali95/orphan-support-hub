import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ServerDraft, ServerHint } from "@/lib/desk/desk-server";
import { callRpc } from "@/lib/rpc-call";

/**
 * مسودّات «أعمالي» وتلميحات التكرار. الطبقة تنقل ولا تحرس: كل دالّةٍ في القاعدة
 * تفحص `country_can(_country, 'import')` قبل أي قراءة. ورقم الهوية لا يُقبل هنا أصلاً.
 */

const code2 = /* @__PURE__ */ z.string().regex(/^[A-Z]{2}$/);
const text80 = /* @__PURE__ */ z.string().max(80);
export const deskDraftEntry = /* @__PURE__ */ z
  .object({
    displayName: text80.optional(),
    gender: text80.optional(),
    birthYear: text80.optional(),
    region: text80.optional(),
    wamyRef: text80.optional(),
  })
  .strict();

export const listDeskDrafts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ country: code2 }).parse(input))
  .handler(({ data, context }) =>
    callRpc<ServerDraft[]>(context.supabase, "desk_draft_list", { _country: data.country }),
  );

export const saveDeskDraftServer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({ country: code2, id: z.string().uuid().nullable(), entry: deskDraftEntry })
      .parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<{ ok: true; id: string }>(context.supabase, "desk_draft_save", {
      _country: data.country,
      _entry: data.entry,
      _id: data.id,
    }),
  );

export const deleteDeskDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ country: code2, id: z.string().uuid() }).parse(input))
  .handler(({ data, context }) =>
    callRpc<{ ok: true }>(context.supabase, "desk_draft_delete", {
      _country: data.country,
      _id: data.id,
    }),
  );

export const deskDuplicateHints = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ country: code2, name: z.string().max(120) }).parse(input),
  )
  .handler(({ data, context }) =>
    callRpc<ServerHint[]>(context.supabase, "desk_duplicate_hints", {
      _country: data.country,
      _name: data.name,
    }),
  );
