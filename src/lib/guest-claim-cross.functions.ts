import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { claimMessage, type Rpc } from "@/lib/guest-checkout.functions";

/** ربط دعم الضيف بحسابٍ ببريدٍ مختلف (docs/design/claim-different-email.ar.md). يُحمَّل مع لوحته وحدها. */
const tokenInput = /* @__PURE__ */ z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

const crossCodeInput = /* @__PURE__ */ tokenInput.extend({
  code: z.string().regex(/^[0-9]{6}$/),
  consent: z.literal(true),
});

/**
 * الربط ببريدٍ مختلف، الخطوة الأولى: يرسل رمزاً من ستّة أرقام إلى بريد الدفع
 * لحسابٍ داخلٍ الآن. البريد لا يعود إلى المتصفّح، وإنما تلميحه وتلميح الحساب.
 */
export const beginCrossClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => tokenInput.parse(input))
  .handler(async ({ data, context }) => {
    const { hitRateLimit } = await import("@/lib/rate-limit");
    if (!(await hitRateLimit("claim_account", `u:${context.userId}`)).allowed) {
      return { ok: false as const, code: "rate_limited", error: claimMessage("rate_limited") };
    }
    const [{ hashClaimToken }, { beginCrossProof }, { supabaseAdmin }, { logServerError }] =
      await Promise.all([
        import("@/lib/claim-token"),
        import("@/lib/guest-claim-flow"),
        import("@/integrations/supabase/client.server"),
        import("@/lib/server-log"),
      ]);
    const db = supabaseAdmin as unknown as Rpc;
    const res = await beginCrossProof(
      {
        rpc: (fn, args) => db.rpc(fn, args),
        sendCode: async (email, pin, proofId) => {
          try {
            const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
            const out = await sendTemplateEmail("notification", email, {
              idempotencyKey: `guest-cross-${proofId}`,
              templateData: {
                title: `رمز ربط دعمك: ${pin} · Your link code: ${pin}`,
                body: "طلب أحدهم ربط دعمك بحسابٍ ببريدٍ آخر. الرمز صالحٌ عشر دقائق. إن لم تكن أنت فتجاهل هذه الرسالة.",
              },
            });
            return { error: out.sent ? null : "recipient_suppressed" };
          } catch (e) {
            logServerError("guest_claim.cross_send", e, {});
            return { error: "send_failed" };
          }
        },
      },
      await hashClaimToken(data.token),
      context.userId,
    );
    if (!res.ok) return { ok: false as const, code: res.code, error: claimMessage(res.code) };
    return { ok: true as const, emailHint: res.emailHint, accountHint: res.accountHint };
  });

/** الخطوة الثانية بجلسة المستخدم: الرمز والموافقة الصريحة، والقاعدة تحكم. */
export const confirmCrossClaimFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => crossCodeInput.parse(input))
  .handler(async ({ data, context }) => {
    const { hitRateLimit } = await import("@/lib/rate-limit");
    if (!(await hitRateLimit("claim_account", `u:${context.userId}`)).allowed) {
      return { ok: false as const, code: "rate_limited", error: claimMessage("rate_limited") };
    }
    const [{ hashClaimToken }, { confirmCrossClaim }] = await Promise.all([
      import("@/lib/claim-token"),
      import("@/lib/guest-claim-flow"),
    ]);
    const db = context.supabase as unknown as Rpc;
    const res = await confirmCrossClaim(
      (fn, args) => db.rpc(fn, args),
      await hashClaimToken(data.token),
      data.code,
      data.consent,
    );
    if (!res.ok) return { ok: false as const, code: res.code, error: claimMessage(res.code) };
    return { ok: true as const, code: res.code, receiptNo: res.receiptNo };
  });
