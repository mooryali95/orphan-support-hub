import { describe, expect, it, vi } from "vitest";
import {
  TEST_CAPTCHA_TOKEN,
  contactErrorStatus,
  hashIp,
  parseContactInput,
  verifyCaptcha,
} from "./contact-form";

const good = {
  email: " a@example.test ",
  category: "payment",
  country: "lk",
  subject: "سؤال",
  body: "متى يصل الإيصال؟",
  locale: "en",
  captchaToken: "tok",
};

describe("نموذج التواصل", () => {
  it("يقبل المدخل الصالح ويطبّعه، ويرفض غيره", () => {
    expect(parseContactInput(good)).toMatchObject({
      email: "a@example.test",
      country: "LK",
      locale: "en",
      consentVersion: null,
    });
    expect(parseContactInput({ ...good, category: "x" })).toBeNull();
    expect(parseContactInput({ ...good, body: "قصير" })).toBeNull();
    expect(parseContactInput({ ...good, email: "no" })).toBeNull();
    expect(parseContactInput({ ...good, captchaToken: "" })).toBeNull();
    expect(parseContactInput({ ...good, consentVersion: 0 })).toBeNull();
  });

  it("captcha: بلا سرّ في live مرفوض، والاختبار برمزه الثابت وحده", async () => {
    expect(
      await verifyCaptcha({ token: "x", secret: undefined, testMode: false, remoteIp: null }),
    ).toEqual({
      ok: false,
      reason: "no_secret",
    });
    expect(
      await verifyCaptcha({
        token: TEST_CAPTCHA_TOKEN,
        secret: undefined,
        testMode: true,
        remoteIp: null,
      }),
    ).toEqual({ ok: true });
    expect(
      await verifyCaptcha({ token: "x", secret: undefined, testMode: true, remoteIp: null }),
    ).toEqual({
      ok: false,
      reason: "failed",
    });
  });

  it("captcha بسرّ: يسأل المزوّد، والرمز الثابت لا يتجاوزه", async () => {
    const yes = vi.fn(async () => new Response(JSON.stringify({ success: true })));
    const no = vi.fn(async () => new Response(JSON.stringify({ success: false })));
    expect(
      await verifyCaptcha({
        token: "t",
        secret: "s",
        testMode: false,
        remoteIp: "1.2.3.4",
        fetcher: yes,
      }),
    ).toEqual({ ok: true });
    expect(
      await verifyCaptcha({
        token: TEST_CAPTCHA_TOKEN,
        secret: "s",
        testMode: true,
        remoteIp: null,
        fetcher: no,
      }),
    ).toEqual({ ok: false, reason: "failed" });
  });

  it("عنوان الشبكة يُجزّأ بملح، والحد يعطي 429", () => {
    expect(hashIp("1.2.3.4", "a")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp("1.2.3.4", "a")).not.toBe(hashIp("1.2.3.4", "b"));
    expect(contactErrorStatus("rate_limited").status).toBe(429);
  });
});
