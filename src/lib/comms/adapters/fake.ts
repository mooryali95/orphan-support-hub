import type { ChannelAdapter, ChannelMessage } from "../types";

/**
 * المحوّل التجريبي: يحفظ الرسائل في الذاكرة ولا يرسل شيئاً. يعمل في وضع الاختبار
 * وحده، ويحتاج `COMMS_FAKE=1` صراحة؛ في live لا يكون جاهزاً أبداً.
 */
export const FAKE_FLAG = "COMMS_FAKE";

const outbox: { msg: ChannelMessage; key: string }[] = [];
const suppressed = new Set<string>();

export const fakeAdapter: ChannelAdapter = {
  id: "fake",
  capabilities: () => ({ channel: "email", testOnly: true, secretNames: [] }),
  isConfigured: (env) => env === "test" && process.env[FAKE_FLAG] === "1",
  async send(msg, idempotencyKey) {
    if (suppressed.has(msg.to.toLowerCase()))
      return { sent: false, reason: "recipient_suppressed" };
    // نفس المفتاح مرتين = رسالة واحدة، كالمزوّد الحقيقي.
    if (!outbox.some((m) => m.key === idempotencyKey)) outbox.push({ msg, key: idempotencyKey });
    return { sent: true };
  },
};

export const fakeOutbox = {
  sent: () => outbox.map((m) => ({ ...m })),
  suppress: (to: string) => void suppressed.add(to.toLowerCase()),
  reset: () => {
    outbox.length = 0;
    suppressed.clear();
  },
};
