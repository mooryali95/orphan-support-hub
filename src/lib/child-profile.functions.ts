import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DISCLOSURE_LEVELS,
  ENTRY_SECTIONS,
  photoPaths,
  PROFILE_SECTIONS,
  type ChildProfile,
  type PhotoProposalRow,
  type ProfileEntriesState,
  type ProfileAdminState,
  type ProfileItem,
} from "@/lib/child-profile";
import { callRpc, type RpcResult } from "@/lib/rpc-call";
import { approvalNeedsAal2 } from "@/lib/session-aal";

/**
 * ملفّ الطفل بالإفصاح الديناميكيّ (20261228117000). القاعدة تقرّر ما يُرى وتسجّل كلّ قراءة؛
 * هنا تُوقَّع صور قسم «الصور» لعشر دقائق، وبعد أن أعادتها القاعدة فقط (أي بعد فحص المنح).
 * التوقيع بعميل الخدمة لأنّ المطّلع الممنوح قد لا يكون كافلاً نشطاً تُجيزه سياسة الخزنة.
 */
const BUCKET = "child-updates";
const SIGNED_SECONDS = 600;

const section = /* @__PURE__ */ z.enum(PROFILE_SECTIONS);
const tags = /* @__PURE__ */ z.array(z.string().regex(/^[a-z0-9_]{2,40}$/)).max(10);
const reason = /* @__PURE__ */ z.string().trim().min(3).max(500);
const future = /* @__PURE__ */ z.string().datetime({ offset: true }).nullable();

type RawProfile = Omit<ChildProfile, "sections"> & {
  sections: Omit<ChildProfile["sections"], "photos"> & {
    photos?: { items: (ProfileItem & { path?: string | null; poster_path?: string | null })[] };
  };
};

type Signer = {
  storage: {
    from: (b: string) => {
      createSignedUrls: (
        paths: string[],
        ttl: number,
      ) => PromiseLike<{ data: Array<{ path: string | null; signedUrl: string | null }> | null }>;
    };
  };
};

export const getChildProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ orphanId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }): Promise<RpcResult<ChildProfile>> => {
    const res = await callRpc<RawProfile>(context.supabase, "child_profile_view", {
      _orphan: data.orphanId,
    });
    if (!res.ok) return res;
    const raw = res.data;
    const paths = photoPaths(raw.sections);
    const urls = new Map<string, string>();
    if (paths.length > 0) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: signed } = await (supabaseAdmin as unknown as Signer).storage
        .from(BUCKET)
        .createSignedUrls(paths, SIGNED_SECONDS);
      for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    }
    const sections = { ...raw.sections };
    if (raw.sections.photos) {
      sections.photos = {
        items: raw.sections.photos.items.map(({ path, poster_path, ...rest }) => ({
          ...rest,
          url: path ? (urls.get(path) ?? null) : null,
          poster_url: poster_path ? (urls.get(poster_path) ?? null) : null,
        })),
      };
    }
    return { ok: true, data: { ...raw, sections } };
  });

export const requestChildProfileSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        orphanId: z.string().uuid(),
        section,
        reason: z.string().trim().min(10).max(500),
      })
      .parse(i),
  )
  .handler(({ data, context }) =>
    callRpc<{ id: string }>(context.supabase, "child_profile_request", {
      _orphan: data.orphanId,
      _section: data.section,
      _reason: data.reason,
    }),
  );

export const getChildProfileAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        orphanId: z.string().uuid().nullable(),
        tag: z.string().max(40).nullable(),
        viewerTag: z.string().max(40).nullable(),
        status: z.enum(["pending", "approved", "rejected"]).nullable(),
        includeInactive: z.boolean(),
      })
      .parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<ProfileAdminState>(context.supabase, "admin_child_profile_state", {
        _orphan: data.orphanId,
        _tag: data.tag,
        _viewer_tag: data.viewerTag,
        _status: data.status,
        _include_inactive: data.includeInactive,
      }),
  );

export const decideChildProfileRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        requestId: z.string().uuid(),
        approve: z.boolean(),
        note: reason,
        expiresAt: future,
        tags,
      })
      .parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ grant_id: string | null }>(context.supabase, "admin_child_profile_decide", {
        _request: data.requestId,
        _approve: data.approve,
        _note: data.note,
        _expires: data.expiresAt,
        _tags: data.tags,
      }),
  );

export const grantChildProfileSection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        orphanId: z.string().uuid(),
        viewerEmail: z.string().trim().email().max(320),
        section,
        expiresAt: future,
        reason,
        tags,
      })
      .parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ id: string }>(context.supabase, "admin_child_profile_grant", {
        _orphan: data.orphanId,
        _viewer_email: data.viewerEmail,
        _section: data.section,
        _expires: data.expiresAt,
        _reason: data.reason,
        _tags: data.tags,
      }),
  );

export const revokeChildProfileGrant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ grantId: z.string().uuid(), reason }).parse(i))
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ ok: true }>(context.supabase, "admin_child_profile_revoke", {
        _grant: data.grantId,
        _reason: data.reason,
      }),
  );

export const setViewerTag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        viewerEmail: z.string().trim().email().max(320),
        tag: z.string().regex(/^[a-z0-9_]{2,40}$/),
        on: z.boolean(),
        reason,
      })
      .parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ changed: boolean }>(context.supabase, "admin_viewer_tag_set", {
        _viewer_email: data.viewerEmail,
        _tag: data.tag,
        _on: data.on,
        _reason: data.reason,
      }),
  );

export const setProfileSectionLevel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ section, level: z.enum(DISCLOSURE_LEVELS), reason }).parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ ok: true }>(context.supabase, "admin_child_profile_section_set", {
        _section: data.section,
        _level: data.level,
        _reason: data.reason,
      }),
  );

/** قرارات المالك (20261228120000): اقتراحات الصور بعينين، والتجديد، وإدخالات فريق الدولة. */
export const getPhotoProposals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ orphanId: z.string().uuid().nullable() }).parse(i))
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ proposals: PhotoProposalRow[] }>(
        context.supabase,
        "admin_child_profile_proposals",
        { _orphan: data.orphanId },
      ),
  );

export const settlePhotoProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ proposalId: z.string().uuid(), approve: z.boolean(), reason }).parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ grant_id: string | null }>(context.supabase, "admin_child_profile_photo_settle", {
        _proposal: data.proposalId,
        _approve: data.approve,
        _reason: data.reason,
      }),
  );

export const renewChildProfileGrant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ grantId: z.string().uuid(), until: future, reason }).parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ id: string; expires_at: string }>(context.supabase, "admin_child_profile_renew", {
        _grant: data.grantId,
        _until: data.until,
        _reason: data.reason,
      }),
  );

export const listProfileEntries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) => z.object({ orphanId: z.string().uuid() }).parse(i))
  .handler(({ data, context }) =>
    callRpc<ProfileEntriesState>(context.supabase, "child_profile_entries_list", {
      _orphan: data.orphanId,
    }),
  );

export const addProfileEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        orphanId: z.string().uuid(),
        section: z.enum(ENTRY_SECTIONS),
        body: z.string().trim().min(1).max(2000),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
      })
      .parse(i),
  )
  .handler(({ data, context }) =>
    callRpc<{ id: string; status: string }>(context.supabase, "child_profile_entry_add", {
      _orphan: data.orphanId,
      _section: data.section,
      _body: data.body,
      _date: data.date,
    }),
  );

export const settleProfileEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z.object({ entryId: z.string().uuid(), approve: z.boolean(), note: reason }).parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ ok: true }>(context.supabase, "child_profile_entry_settle", {
        _entry: data.entryId,
        _approve: data.approve,
        _note: data.note,
      }),
  );

/** استثناء دولة الإدخال: جهةٌ تسجّل أطفالاً من دولةٍ غير دولتها، بسببٍ مكتوب (مشرف aal2). */
export const setIntakeCountryException = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: unknown) =>
    z
      .object({
        orgId: z.string().uuid(),
        country: z.string().regex(/^[A-Z]{2}$/),
        on: z.boolean(),
        reason: z.string().trim().min(10).max(500),
      })
      .parse(i),
  )
  .handler(
    ({ data, context }) =>
      approvalNeedsAal2(context.claims) ??
      callRpc<{ changed: boolean }>(context.supabase, "admin_intake_country_exception_set", {
        _org: data.orgId,
        _country: data.country,
        _on: data.on,
        _reason: data.reason,
      }),
  );
