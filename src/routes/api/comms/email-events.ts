import { createFileRoute } from "@tanstack/react-router";

/**
 * الارتداد والشكوى من مزوّد البريد (مركز التواصل، المرحلة الأولى).
 *
 * يُفحص التوقيع قبل أيّ قراءة أو كتابة بالسرّ المسمّى `COMMS_EMAIL_WEBHOOK_SECRET`
 * (الاسم وحده في الشيفرة، والقيمة في بيئة الخادم). بلا سرّ مضبوط يرفض المسار كل طلب.
 * كل حدث يمرّ بـ`cc_provider_event` لدور الخدمة: الارتداد الصلب والشكوى يضيفان إيقافاً
 * عاماً للعنوان، والارتداد المؤقت يُسجَّل بلا إيقاف، والحدث المكرّر بلا أثر.
 * الشكل الموحّد في src/lib/contact-center/email-events.ts، والخطوة في دليل الإطلاق.
 */
export const Route = createFileRoute("/api/comms/email-events")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { EMAIL_EVENTS_SECRET_ENV, parseEmailEvents, verifyEmailEvents } =
          await import("@/lib/contact-center/email-events");
        const raw = await request.text();
        const verdict = verifyEmailEvents({
          rawBody: raw,
          timestamp: request.headers.get("x-kahatayn-timestamp"),
          signature: request.headers.get("x-kahatayn-signature"),
          secret: process.env[EMAIL_EVENTS_SECRET_ENV],
          nowSeconds: Math.floor(Date.now() / 1000),
        });
        if (!verdict.ok) {
          const status = verdict.reason === "no_secret" ? 503 : 401;
          return Response.json({ ok: false, error: verdict.reason }, { status });
        }
        const events = parseEmailEvents(raw);
        if (!events) return Response.json({ ok: false, error: "bad_body" }, { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { logServerError } = await import("@/lib/server-log");
        const { callRpc } = await import("@/lib/rpc-call");
        const provider = (request.headers.get("x-kahatayn-provider") ?? "email")
          .toLowerCase()
          .replace(/[^a-z0-9_]/g, "")
          .slice(0, 40);
        let suppressed = 0;
        for (const e of events) {
          const r = await callRpc<{ duplicate: boolean; suppressed: boolean }>(
            supabaseAdmin,
            "cc_provider_event",
            {
              _provider: provider.length >= 2 ? provider : "email",
              _event_id: e.id,
              _type: e.type,
              _email: e.email,
            },
          );
          if (!r.ok) {
            const ref = logServerError("comms.email_event", r.error);
            // فشلٌ يعيده المزوّد لاحقاً؛ ما سُجّل قبله لا يتكرّر أثره.
            return Response.json({ ok: false, error: "failed", ref }, { status: 500 });
          }
          if (!r.data.duplicate && r.data.suppressed) suppressed += 1;
        }
        return Response.json({ ok: true, received: events.length, suppressed });
      },
    },
  },
});
