import { createFileRoute } from "@tanstack/react-router";

/** بريد صاحب الجلسة إن كان مؤكَّداً، من خادم الدخول لا من الرمز وحده؛ وإلا فكالزائر. */
async function accountEmail(request: Request): Promise<string | null> {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin.auth.getUser(token).then(
    ({ data }) => (data.user?.email_confirmed_at && data.user.email) || null,
    () => null,
  );
}

/**
 * نموذج التواصل العام (مركز التواصل، المرحلة الثانية).
 *
 * ومن دخل بحسابه يرسل بلا captcha وببريد حسابه، فلا يُغلق بابه حين لا يُضبط مفتاحها.
 * GET يعيد نصّ الموافقة المعتمد لغرض الخدمة (إن وُجد) ومفتاح captcha العام.
 * POST يفحص captcha أولاً (سرّ مسمّى `COMMS_CAPTCHA_SECRET`؛ بلا سرّ يُرفض كل طلب إلا في
 * وضع الاختبار برمزه الثابت)، ثم `public_contact_submit` لدور الخدمة: حدّ المعدل (429)،
 * وجهة بهاش البريد أو عميل محتمل جديد، ومحادثة وتذكرة. بلا مرفقات.
 */
export const Route = createFileRoute("/api/comms/contact")({
  server: {
    handlers: {
      GET: async () => {
        const { CAPTCHA_SITE_KEY_ENV, CAPTCHA_SECRET_ENV } =
          await import("@/lib/contact-center/contact-form");
        const { commsEnv } = await import("@/lib/comms/registry");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { callRpc } = await import("@/lib/rpc-call");
        const consent = await callRpc<{ version: number; body_ar: string; body_en: string } | null>(
          supabaseAdmin,
          "cc_consent_text_current",
          { _purpose: "service", _channel: "email" },
        );
        const test = commsEnv() === "test" && !process.env[CAPTCHA_SECRET_ENV];
        return Response.json({
          ok: true,
          consent: consent.ok ? consent.data : null,
          captcha: test
            ? { mode: "test" }
            : { mode: "turnstile", siteKey: process.env[CAPTCHA_SITE_KEY_ENV] ?? null },
          // بلا المفتاحين معاً لا يُرسَل من هنا شيء: تقولها الصفحة من أوّلها، لا بعد أن تُكتب الرسالة
          open:
            test ||
            Boolean(process.env[CAPTCHA_SECRET_ENV] && process.env[CAPTCHA_SITE_KEY_ENV]?.trim()),
        });
      },
      POST: async ({ request }) => {
        const { CAPTCHA_SECRET_ENV, contactErrorStatus, hashIp, parseContactInput, verifyCaptcha } =
          await import("@/lib/contact-center/contact-form");
        const { commsEnv } = await import("@/lib/comms/registry");
        const { clientIp } = await import("@/lib/rate-limit");
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false, error: "bad_input" }, { status: 400 });
        }
        // الداخل بحسابٍ مؤكَّد البريد معروفٌ من جلسته: لا captcha عليه، وبريده من حسابه لا من النموذج.
        const account = await accountEmail(request);
        const input = parseContactInput(
          account && body && typeof body === "object"
            ? { ...body, email: account, captchaToken: "account" }
            : body,
        );
        if (!input) return Response.json({ ok: false, error: "bad_input" }, { status: 400 });

        const secret = process.env[CAPTCHA_SECRET_ENV];
        const ip = clientIp(request);
        const captcha = account
          ? ({ ok: true } as const)
          : await verifyCaptcha({
              token: input.captchaToken,
              secret,
              testMode: commsEnv() === "test",
              remoteIp: ip === "unknown" ? null : ip,
            });
        if (!captcha.ok) {
          const status = captcha.reason === "no_secret" ? 503 : 403;
          return Response.json({ ok: false, error: captcha.reason }, { status });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { logServerError } = await import("@/lib/server-log");
        const { callRpc } = await import("@/lib/rpc-call");
        const r = await callRpc<{ conversation_id: string }>(
          supabaseAdmin,
          "public_contact_submit",
          {
            _email: input.email,
            _category: input.category,
            _country: input.country,
            _subject: input.subject,
            _body: input.body,
            _locale: input.locale,
            _ip_hash: hashIp(ip, secret || process.env["SUPABASE_SERVICE_ROLE_KEY"] || "test"),
            _consent_version: input.consentVersion,
          },
        );
        if (!r.ok) {
          const mapped = contactErrorStatus(r.error);
          if (mapped.status === 500) {
            const ref = logServerError("comms.contact", r.error);
            return Response.json({ ok: false, error: "failed", ref }, { status: 500 });
          }
          return Response.json({ ok: false, error: mapped.error }, { status: mapped.status });
        }
        // لا يُعاد معرّف المحادثة: الرسالة وصلت، والرد بالبريد.
        return Response.json({ ok: true });
      },
    },
  },
});
