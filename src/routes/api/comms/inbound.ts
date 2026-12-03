import { createFileRoute } from "@tanstack/react-router";

/**
 * البريد الوارد (مركز التواصل، المرحلة الثانية).
 *
 * يُفحص التوقيع قبل أيّ قراءة أو كتابة بالسرّ المسمّى `COMMS_INBOUND_WEBHOOK_SECRET`؛
 * بلا سرّ مضبوط يرفض المسار كل طلب. الرد برمز `reply+` يصل إلى محادثته، والرمز المجهول
 * أو المنتهي مرفوض. المرفقات لا تُحفظ: أسماؤها وحدها. الشكل في
 * src/lib/contact-center/inbound.ts، والحفظ في `cc_inbound_ingest` لدور الخدمة.
 */
export const Route = createFileRoute("/api/comms/inbound")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { INBOUND_SECRET_ENV, inboundErrorStatus, parseInbound, verifyInbound } =
          await import("@/lib/contact-center/inbound");
        const raw = await request.text();
        const verdict = verifyInbound({
          rawBody: raw,
          timestamp: request.headers.get("x-kahatayn-timestamp"),
          signature: request.headers.get("x-kahatayn-signature"),
          secret: process.env[INBOUND_SECRET_ENV],
          nowSeconds: Math.floor(Date.now() / 1000),
        });
        if (!verdict.ok) {
          const status = verdict.reason === "no_secret" ? 503 : 401;
          return Response.json({ ok: false, error: verdict.reason }, { status });
        }
        const mail = parseInbound(raw);
        if (!mail) return Response.json({ ok: false, error: "bad_body" }, { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { logServerError } = await import("@/lib/server-log");
        const { callRpc } = await import("@/lib/rpc-call");
        const r = await callRpc<{ duplicate: boolean; threaded?: boolean }>(
          supabaseAdmin,
          "cc_inbound_ingest",
          {
            _provider_message_id: mail.id,
            _from_email: mail.from,
            _reply_token: mail.replyToken,
            _subject: mail.subject,
            _body: mail.text,
            _attachment_names: mail.attachmentNames,
          },
        );
        if (!r.ok) {
          const mapped = inboundErrorStatus(r.error);
          if (mapped.status === 500) {
            const ref = logServerError("comms.inbound", r.error);
            return Response.json({ ok: false, error: "failed", ref }, { status: 500 });
          }
          return Response.json({ ok: false, error: mapped.error }, { status: mapped.status });
        }
        return Response.json({
          ok: true,
          duplicate: r.data.duplicate,
          threaded: Boolean(r.data.threaded),
          attachments_dropped: mail.attachmentNames.length,
        });
      },
    },
  },
});
