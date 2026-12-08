import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { claimMessage, type Rpc } from "@/lib/guest-checkout.functions";

const tokenInput = /* @__PURE__ */ z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

/** الربط نفسه بجلسة المستخدم: القاعدة تحكم بالرمز والبريد المؤكَّد معاً. */
export const claimGuestSupport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => tokenInput.parse(input))
  .handler(async ({ data, context }) => {
    const { hitRateLimit } = await import("@/lib/rate-limit");
    if (!(await hitRateLimit("claim_account", `u:${context.userId}`)).allowed) {
      return { ok: false as const, code: "rate_limited", error: claimMessage("rate_limited") };
    }
    const { hashClaimToken } = await import("@/lib/claim-token");
    const res = await (context.supabase as unknown as Rpc).rpc("claim_guest_support", {
      _token_hash: await hashClaimToken(data.token),
    });
    const out = res.data as { ok?: boolean; code?: string; receipt_no?: string } | null;
    if (res.error || !out?.ok) {
      const code = out?.code ?? "failed";
      return { ok: false as const, code, error: claimMessage(code) };
    }
    // claimed | claimed_child | resume_needed | claimed_general
    return { ok: true as const, receiptNo: out.receipt_no ?? null, code: out.code ?? "claimed" };
  });
