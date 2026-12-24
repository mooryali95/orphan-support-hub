import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * بلاغ حماية الطفل من نموذج الزائر.
 *
 * يمرّ من الخادم وحده: القاعدة تعدّ لكلّ مُرسِلٍ على حدة (حسابه إن كان داخلاً، وإلا هاش عنوانه)
 * فلا يُغلق من يُغرق النموذجَ البابَ على غيره. لا captcha هنا: من جاء يبلّغ عن طفلٍ لا يُطلب منه
 * لغزٌ قد لا يُفتح. ولا يُكتب من البلاغ شيءٌ في سجلّ الخادم.
 */
export const CONCERN_MIN = 20;
export const CONCERN_MAX = 5000;

const short = /* @__PURE__ */ z.string().trim().max(200).nullish();
const input = /* @__PURE__ */ z.object({
  concern: z.string().trim().min(CONCERN_MIN).max(CONCERN_MAX),
  childRef: short,
  name: short,
  contact: short,
});

export type ReportError = "rate_limited" | "concern_length" | "failed";
export type ReportResult = { ok: true; ref: string } | { ok: false; error: ReportError };

/** المرجع نفسه الذي يراه المسؤول في طابوره (`safeguarding_ref`). */
export const reportRef = (id: string) => `H-${id.slice(0, 8).toUpperCase()}`;

export const reportErrorOf = (message: string): ReportError =>
  message.includes("rate_limited")
    ? "rate_limited"
    : message.includes("concern_length")
      ? "concern_length"
      : "failed";

export const sendSafeguardingReport = createServerFn({ method: "POST" })
  .validator((raw: unknown) => input.parse(raw))
  .handler(async ({ data }): Promise<ReportResult> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { clientIp } = await import("@/lib/rate-limit");
    const { hashIp } = await import("@/lib/contact-center/contact-form");
    const { callRpc } = await import("@/lib/rpc-call");
    const request = getRequest();

    // الحساب من جلسته المتحقَّق منها لا من النموذج، وجلسةٌ منتهية لا تردّ بلاغاً: يُكتب بلا حساب.
    const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
    const reporter = token
      ? await supabaseAdmin.auth.getClaims(token).then(
          (r) => r.data?.claims.sub ?? null,
          () => null,
        )
      : null;
    const ip = clientIp(request);
    const r = await callRpc<string>(supabaseAdmin, "submit_safeguarding_report", {
      _concern: data.concern,
      _child_ref: data.childRef || null,
      _reporter_name: data.name || null,
      _reporter_contact: data.contact || null,
      _reporter: reporter,
      // الملح سرٌّ في الخادم، فلا يُعرف عنوان المُبلِّغ من هاشه.
      _ip_hash:
        ip === "unknown" ? null : hashIp(ip, process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "report"),
    });
    if (!r.ok) {
      const error = reportErrorOf(r.error);
      if (error === "failed") {
        const { logServerError } = await import("@/lib/server-log");
        logServerError("safeguarding.report", r.error);
      }
      return { ok: false, error };
    }
    return { ok: true, ref: reportRef(r.data) };
  });
