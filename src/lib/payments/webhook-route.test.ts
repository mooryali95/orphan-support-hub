import { afterEach, describe, expect, it, vi } from "vitest";

import { handleProviderWebhook, MAX_WEBHOOK_BODY } from "@/lib/payments/webhook-route";

const post = (body = "{}") =>
  new Request("https://x.test/api/payments/webhook", { method: "POST", body });

describe("باب webhook المشترك (والمسار القديم الذي يفوّض إليه)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("بيئةٌ مجهولة أو مزوّدٌ مجهول أو يدوي: 404 قبل قراءة الجسم", async () => {
    expect((await handleProviderWebhook(post(), "creem", "staging")).status).toBe(404);
    expect((await handleProviderWebhook(post(), "nope", "live")).status).toBe(404);
    expect((await handleProviderWebhook(post(), "manual", "live")).status).toBe(404);
  });

  it("المزوّد التجريبي لا يقبل حدث live، وCreem غير المهيّأ لا يقبل شيئاً", async () => {
    vi.stubEnv("PAYMENTS_FAKE_SECRET", "test-secret-0123456789");
    expect((await handleProviderWebhook(post(), "fake", "live")).status).toBe(404);
    vi.stubEnv("CREEM_API_KEY", "");
    expect((await handleProviderWebhook(post(), "creem", "live")).status).toBe(404);
  });

  it("جسمٌ فوق الحدّ يُرفض بـ413", async () => {
    vi.stubEnv("PAYMENTS_FAKE_SECRET", "test-secret-0123456789");
    vi.stubEnv("PAYMENTS_FAKE", "1");
    const big = "x".repeat(MAX_WEBHOOK_BODY + 1);
    expect((await handleProviderWebhook(post(big), "fake", "test")).status).toBe(413);
  });
});
