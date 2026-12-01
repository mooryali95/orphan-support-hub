import { afterEach, describe, expect, it, vi } from "vitest";

import { loadStoppedProviders, paymentProvider } from "./index";
import { fakeProvider, FAKE_SIGNATURE_HEADER, signFakePayload } from "./providers/fake";
import { capabilitiesOf, isProviderReady, providerById, registeredProviders } from "./registry";

afterEach(() => {
  vi.unstubAllEnvs();
});

const event = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    id: "evt_1",
    kind: "payment.succeeded",
    guest_support_id: "g1",
    checkout_id: "fake_k",
    payment_id: "pay_1",
    amount: 25,
    currency: "USD",
    email: "payer@example.test",
    ...over,
  });

describe("سجلّ المحوّلات", () => {
  it("كل محوّل مسجّل يصرّح بقدراته ويستضيف الدفع وحده", () => {
    expect(
      registeredProviders()
        .map((p) => p.id)
        .sort(),
    ).toEqual(["creem", "fake", "manual"]);
    for (const p of registeredProviders()) {
      const caps = capabilitiesOf(p);
      expect(caps.hostedOnly).toBe(true);
      for (const name of caps.secretNames) expect(name).toMatch(/^[A-Z][A-Z0-9_]{2,80}$/);
    }
    expect(providerById("toString")).toBeNull();
    expect(providerById("stripe")).toBeNull();
  });

  it("المزوّد التجريبي لا يكون جاهزاً في live ولا في الإنتاج", () => {
    vi.stubEnv("PAYMENTS_FAKE", "1");
    vi.stubEnv("PAYMENTS_FAKE_SECRET", "");
    expect(isProviderReady("fake", "test")).toBe(false);
    vi.stubEnv("PAYMENTS_FAKE_SECRET", "a-test-only-secret-1234");
    expect(isProviderReady("fake", "test")).toBe(true);
    expect(isProviderReady("fake", "live")).toBe(false);
    expect(fakeProvider.isConfigured.call(fakeProvider)).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(isProviderReady("fake", "test")).toBe(false);
  });

  it("الإيقاف الطارئ: لا جاهزية ولا مسار افتراضي لمزوّدٍ موقوف", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "creem");
    vi.stubEnv("CREEM_API_KEY", "k");
    vi.stubEnv("CREEM_WEBHOOK_SECRET", "s");
    vi.stubEnv("CREEM_PRODUCT_MONTHLY", "m");
    expect(isProviderReady("creem", "live")).toBe(true);
    expect(paymentProvider().id).toBe("creem");
    const stopped = new Set(["creem"]);
    expect(isProviderReady("creem", "live", stopped)).toBe(false);
    expect(paymentProvider(stopped).id).toBe("manual");
  });

  it("قائمة الإيقاف تُغلق عند الشكّ: تعذّر القراءة يوقف كلّ مزوّدٍ إلكتروني", async () => {
    const ok = await loadStoppedProviders({
      rpc: async () => ({ data: ["creem"], error: null }),
    });
    expect([...ok]).toEqual(["creem"]);
    const failed = await loadStoppedProviders({
      rpc: async () => ({ data: null, error: { message: "down" } }),
    });
    expect(failed.has("creem")).toBe(true);
    expect(failed.has("manual")).toBe(false);
  });

  it("الغلاف القديم كما هو: Creem بلا أسرار يعني التحويل اليدوي", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "creem");
    vi.stubEnv("CREEM_API_KEY", "");
    expect(paymentProvider().id).toBe("manual");
  });
});

describe("عقد المحوّل: المزوّد التجريبي", () => {
  it("بلا PAYMENTS_FAKE_SECRET صريح لا سرّ افتراضي: كل حدثٍ مرفوض", () => {
    vi.stubEnv("PAYMENTS_FAKE_SECRET", "");
    const raw = event();
    const forged = signFakePayload(raw, "fake-sandbox-secret");
    expect(fakeProvider.verifyWebhook(raw, new Headers({ [FAKE_SIGNATURE_HEADER]: forged }))).toBe(
      false,
    );
    expect(() => signFakePayload(raw)).toThrow();
    vi.unstubAllEnvs();
  });

  it("يرفض التوقيع المعدَّل والمفقود", () => {
    vi.stubEnv("PAYMENTS_FAKE_SECRET", "a-test-only-secret-1234");
    const raw = event();
    const good = new Headers({ [FAKE_SIGNATURE_HEADER]: signFakePayload(raw) });
    expect(fakeProvider.verifyWebhook(raw, good)).toBe(true);
    expect(fakeProvider.verifyWebhook(event({ amount: 26 }), good)).toBe(false);
    expect(fakeProvider.verifyWebhook(raw, new Headers())).toBe(false);
  });

  it("يحوّل كل حالة إلى نوع حدثٍ معروف ويحفظ المعرّف لمنع التكرار", () => {
    const e = fakeProvider.parseEvent(event({ kind: "payment.refunded", refunded_amount: 10 }));
    expect(e).toMatchObject({
      providerEventId: "evt_1",
      kind: "payment.refunded",
      guestSupportId: "g1",
      refundedAmount: 10,
    });
    expect(fakeProvider.parseEvent(event({ kind: "weird" })).kind).toBe("unknown");
    expect(() => fakeProvider.parseEvent(event({ id: "" }))).toThrow();
  });

  it("ينشئ جلسة بلا تغيير المبلغ ويعود إلى رابط العودة", async () => {
    const s = await fakeProvider.createCheckout({
      guestSupportId: "g1",
      amount: 25,
      currency: "USD",
      recurring: false,
      idempotencyKey: "k",
      description: "x",
      returnUrl: "https://example.test/support/thanks?g=g1",
      cancelUrl: "https://example.test/support",
    });
    expect(s.checkoutUrl).toBe("https://example.test/support/thanks?g=g1&fake_checkout=fake_k");
  });
});
