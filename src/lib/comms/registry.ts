import { emailAdapter } from "./adapters/email";
import { fakeAdapter } from "./adapters/fake";
import type { ChannelAdapter, CommsEnv } from "./types";

/**
 * سجل محوّلات القنوات: تسجيل ثابت في الكود على نمط src/lib/payments/registry.ts.
 * إضافة قناة = ملف في adapters/ وسطر هنا، ثم اختبار العقد. الإرسال نفسه لا يجري
 * إلا لصف مرّ ببوابة القاعدة (comm_can_send) عند الإدراج وعند السحب.
 */
const ADAPTERS: Readonly<Record<string, ChannelAdapter>> = {
  email: emailAdapter,
  fake: fakeAdapter,
};

export function adapterById(id: string): ChannelAdapter | null {
  return Object.hasOwn(ADAPTERS, id) ? (ADAPTERS[id] ?? null) : null;
}

export function registeredAdapters(): ChannelAdapter[] {
  return Object.values(ADAPTERS);
}

export function commsEnv(): CommsEnv {
  return process.env["COMMS_ENV"] === "test" && process.env["NODE_ENV"] !== "production"
    ? "test"
    : "live";
}

/** المحوّل التجريبي لا يكون جاهزاً في live أبداً. */
export function isAdapterReady(id: string, env: CommsEnv = commsEnv()): boolean {
  const a = adapterById(id);
  if (!a) return false;
  if (env === "live" && a.capabilities().testOnly) return false;
  return a.isConfigured(env);
}

/** محوّل البريد للمصرّف: التجريبي في وضع الاختبار متى فُعّل، وإلا البريد الحقيقي. */
export function emailAdapterFor(env: CommsEnv = commsEnv()): ChannelAdapter {
  return env === "test" && isAdapterReady("fake", env) ? fakeAdapter : emailAdapter;
}
