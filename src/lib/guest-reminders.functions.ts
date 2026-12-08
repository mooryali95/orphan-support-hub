import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Rpc } from "@/lib/guest-checkout.functions";

const tokenInput = /* @__PURE__ */ z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

async function admin(): Promise<Rpc> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Rpc;
}

/**
 * `/claim#t=…`: رابط التذكير بلا معرّف دعم، فالرمز وحده يدلّ عليه
 * (`guest_claim_resolve`). لا يُرجع إلا المعرّف، ثم تكمل صفحة الشكر المسار
 * المعتاد بالرمز نفسه. محدودٌ بالعنوان كقراءة الإيصال.
 */
export const resolveGuestClaim = createServerFn({ method: "POST" })
  .validator((input: unknown) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const { limitCurrentRequest } = await import("@/lib/rate-limit");
    if (!(await limitCurrentRequest("search")).allowed) {
      return { ok: false as const, guestId: null };
    }
    const { hashClaimToken } = await import("@/lib/claim-token");
    const res = await (
      await admin()
    ).rpc("guest_claim_resolve", {
      _token_hash: await hashClaimToken(data.token),
    });
    const id = typeof res.data === "string" ? res.data : null;
    return res.error || !id
      ? { ok: false as const, guestId: null }
      : { ok: true as const, guestId: id };
  });

/** `/claim#s=…`: يوقف تذكيرات التسجيل لهذا البريد (`guest_mail_stop`). */
export const stopGuestReminders = createServerFn({ method: "POST" })
  .validator((input: unknown) => tokenInput.parse(input))
  .handler(async ({ data }) => {
    const { limitCurrentRequest } = await import("@/lib/rate-limit");
    if (!(await limitCurrentRequest("auth")).allowed) {
      return { ok: false as const, code: "rate_limited" as const };
    }
    const { hashClaimToken } = await import("@/lib/claim-token");
    const res = await (
      await admin()
    ).rpc("guest_mail_stop", {
      _token_hash: await hashClaimToken(data.token),
    });
    if (res.error) return { ok: false as const, code: "failed" as const };
    return res.data === true
      ? { ok: true as const, code: null }
      : { ok: false as const, code: "invalid" as const };
  });
