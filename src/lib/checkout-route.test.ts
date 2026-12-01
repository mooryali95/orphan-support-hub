import { describe, expect, it, vi } from "vitest";

import { checkoutRequest, pickCheckoutRoute, type RouteCheck } from "./checkout-route";

const yes = (provider: string, method = "card"): RouteCheck => ({
  ok: true,
  option: { provider, method },
  version: 3,
});
const known = () => true;

describe("startCheckout: اختيار الطريقة", () => {
  it("اختيارٌ صريح منشور يُقبل كما هو", async () => {
    const check = vi.fn(async (p: string) => yes(p, "card_egp"));
    const r = await pickCheckoutRoute({
      provider: "creem",
      method: "card_egp",
      allowManual: false,
      defaultProvider: "creem",
      known,
      check,
    });
    expect(r).toEqual({ ok: true, provider: "creem", method: "card_egp", version: 3 });
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("اختيارٌ صريح مرفوض لا يُستبدل بغيره", async () => {
    const check = vi.fn(async (p: string): Promise<RouteCheck> =>
      p === "creem" ? { ok: false } : yes(p),
    );
    const r = await pickCheckoutRoute({
      provider: "creem",
      method: "card",
      allowManual: true,
      defaultProvider: "creem",
      known,
      check,
    });
    expect(r).toEqual({ ok: false });
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("دولةٌ يدوية فقط: اليدوي يُقبل حين قالته الواجهة", async () => {
    const check = vi.fn(async (p: string): Promise<RouteCheck> =>
      p === "manual" ? yes("manual", "bank") : { ok: false },
    );
    const r = await pickCheckoutRoute({
      provider: null,
      method: null,
      allowManual: true,
      defaultProvider: "creem",
      known,
      check,
    });
    expect(r).toEqual({ ok: true, provider: "manual", method: "bank", version: 3 });
  });

  it("لا تحويل صامت إلى اليدوي بلا إذن الواجهة", async () => {
    const check = vi.fn(async (p: string): Promise<RouteCheck> =>
      p === "manual" ? yes("manual") : { ok: false },
    );
    const r = await pickCheckoutRoute({
      provider: null,
      method: null,
      allowManual: false,
      defaultProvider: "creem",
      known,
      check,
    });
    expect(r).toEqual({ ok: false });
    expect(check).not.toHaveBeenCalledWith("manual", null);
  });

  it("مزوّدٌ غير مسجّل في الكود يُرفض ولو نُشر", async () => {
    const r = await pickCheckoutRoute({
      provider: "ghost",
      method: "x1",
      allowManual: false,
      defaultProvider: "creem",
      known: (p) => p !== "ghost",
      check: async (p) => yes(p),
    });
    expect(r).toEqual({ ok: false });
  });
});

describe("طلب الدفع من لوحة الطرق", () => {
  const choice = (provider: string) => ({ provider, method: "m1", payerCountry: "LK" });

  it("ينتظر تحميل اللوحة", () => {
    expect(
      checkoutRequest({ loaded: false, choice: null, online: false, manual: false }),
    ).toBeNull();
  });

  it("المعروض يدوي: يرسل allowManual", () => {
    expect(
      checkoutRequest({ loaded: true, choice: choice("manual"), online: false, manual: true }),
    ).toMatchObject({ provider: "manual", allowManual: true, payerCountry: "LK" });
  });

  it("لا طريقة إلكترونية واليدوي منشور: allowManual", () => {
    expect(
      checkoutRequest({ loaded: true, choice: null, online: false, manual: true }),
    ).toMatchObject({ provider: null, allowManual: true });
  });

  it("طريقةٌ إلكترونية مختارة: لا allowManual", () => {
    expect(
      checkoutRequest({ loaded: true, choice: choice("creem"), online: true, manual: true }),
    ).toMatchObject({ provider: "creem", allowManual: false });
  });
});
