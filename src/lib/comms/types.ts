// منفذ القنوات: عقد واحد لكل محوّل (البريد الآن، وSMS وواتساب لاحقاً).
// Channel port: one contract per adapter, on the pattern of src/lib/payments/types.ts.

export type ChannelCode = "email" | "sms" | "whatsapp" | "push";
export type CommsEnv = "live" | "test";

export type ChannelMessage = {
  to: string;
  templateData: Record<string, unknown>;
  /** عنوان Reply-To برمز المحادثة، للبريد وحده. */
  replyTo?: string;
};

export type ChannelSendResult = { sent: true } | { sent: false; reason: "recipient_suppressed" };

export type ChannelCapabilities = {
  channel: ChannelCode;
  /** محوّل للاختبار وحده: لا يكون جاهزاً في live أبداً. */
  testOnly: boolean;
  /** أسماء الأسرار في متغيرات البيئة، بلا قيمها. */
  secretNames: readonly string[];
};

export interface ChannelAdapter {
  readonly id: string;
  capabilities(): ChannelCapabilities;
  isConfigured(env: CommsEnv): boolean;
  /** مفتاح التفرّد يمنع رسالة ثانية عند إعادة المحاولة. */
  send(msg: ChannelMessage, idempotencyKey: string): Promise<ChannelSendResult>;
}
