import { beforeEach, describe, expect, it } from "vitest";

import { failNext, fakeCalls, fakeProvider, resetFake } from "./providers/fake";
import { registeredProviders } from "./registry";
import type { PaymentProvider } from "./types";

/**
 * ما يصرّح به المحوّل يقدر عليه: زرّ «حدّث بطاقتك» وإيقاف الخصم يقرآن هذه القدرات، فقدرةٌ
 * مُعلنة بلا طريقةٍ تعني زرّاً لا يعمل، واشتراكٌ بلا تصريحٍ يعني أننا لا نعرف كيف نوقفه.
 */
function problems(p: PaymentProvider): string[] {
  const caps = p.capabilities?.();
  const out: string[] = [];
  if (!caps) return p.supportsRecurring() ? ["recurring_without_capabilities"] : out;
  if (caps.recurring !== "none") {
    if (typeof caps.portal !== "boolean") out.push("portal_not_stated");
    if (typeof caps.pause !== "boolean") out.push("pause_not_stated");
  }
  if (caps.portal && !p.billingPortalLink) out.push("portal_without_method");
  if (caps.pause && !(p.pauseSubscription && p.resumeSubscription)) {
    out.push("pause_without_methods");
  }
  return out;
}

describe("قدرات المحوّلات", () => {
  it("كلّ محوّلٍ مسجّل يفي بما يصرّح به", () => {
    for (const p of registeredProviders()) expect(problems(p), p.id).toEqual([]);
  });

  it("creem والتجريبي لهما صفحة بطاقةٍ وإيقاف، والتحويل اليدوي بلا هذا ولا ذاك", () => {
    const caps = Object.fromEntries(
      registeredProviders().map((p) => {
        const c = p.capabilities!();
        return [p.id, [c.portal, c.pause]];
      }),
    );
    expect(caps).toEqual({ creem: [true, true], fake: [true, true], manual: [false, false] });
  });

  it("الفحص نفسه يرفض محوّلاً ناقصاً", () => {
    const base = fakeProvider.capabilities!();
    const { portal: _p, pause: _q, ...silent } = base;
    const bare = (capabilities: PaymentProvider["capabilities"]): PaymentProvider => ({
      id: "x",
      ...(capabilities ? { capabilities } : {}),
      isConfigured: () => true,
      supportsRecurring: () => true,
      createCheckout: fakeProvider.createCheckout,
      verifyWebhook: () => false,
      parseEvent: fakeProvider.parseEvent,
      cancelSubscription: async () => {},
    });
    expect(problems(bare(() => silent as never))).toEqual([
      "portal_not_stated",
      "pause_not_stated",
    ]);
    expect(problems(bare(() => base))).toEqual(["portal_without_method", "pause_without_methods"]);
    expect(problems(bare(undefined))).toEqual(["recurring_without_capabilities"]);
  });
});

describe("المزوّد التجريبي", () => {
  beforeEach(() => resetFake());

  it("يسجّل ما طُلب منه بترتيبه", async () => {
    await expect(
      fakeProvider.billingPortalLink!({ customerId: "c", subscriptionId: "sub 1" }),
    ).resolves.toEqual({ url: "https://fake.invalid/portal/sub%201" });
    await fakeProvider.pauseSubscription!("s1");
    await fakeProvider.resumeSubscription!("s1");
    await fakeProvider.cancelSubscription("s1");
    expect(fakeCalls).toEqual([
      { action: "portal", subscriptionId: "sub 1" },
      { action: "pause", subscriptionId: "s1" },
      { action: "resume", subscriptionId: "s1" },
      { action: "cancel", subscriptionId: "s1" },
    ]);
  });

  it("يفشل العدد المطلوب ثم ينجح، ولا يمسّ غيره", async () => {
    failNext("pause", 2);
    await expect(fakeProvider.pauseSubscription!("s")).rejects.toThrow();
    await expect(fakeProvider.resumeSubscription!("s")).resolves.toBeUndefined();
    await expect(fakeProvider.pauseSubscription!("s")).rejects.toThrow();
    await expect(fakeProvider.pauseSubscription!("s")).resolves.toBeUndefined();
  });
});
