import type { ChannelAdapter } from "../types";

/**
 * محوّل البريد: يلفّ send-email.ts الحالي (قالب notification عبر Lovable).
 * يُحمَّل الإرسال كسولاً فلا يدخل مفتاح الخادم إلى حزمة العميل.
 */
export const EMAIL_SECRET = "LOVABLE_API_KEY";

export const emailAdapter: ChannelAdapter = {
  id: "email",
  capabilities: () => ({ channel: "email", testOnly: false, secretNames: [EMAIL_SECRET] }),
  isConfigured: () => Boolean(process.env[EMAIL_SECRET]),
  async send(msg, idempotencyKey) {
    const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
    return sendTemplateEmail("notification", msg.to, {
      templateData: msg.templateData,
      idempotencyKey,
      ...(msg.replyTo ? { replyTo: msg.replyTo } : {}),
    });
  },
};
