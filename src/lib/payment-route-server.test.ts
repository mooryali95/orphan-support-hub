import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RouteRow } from "@/lib/payment-routes";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));

const { routedChoice } = await import("@/lib/payment-route-server");

const route = (r: Partial<RouteRow> & Pick<RouteRow, "scope" | "priority" | "provider">) => ({
  method: "card",
  label_ar: "بطاقة",
  label_en: "Card",
  currency: "USD",
  min: null,
  max: null,
  recurring: true,
  ...r,
});

const published = {
  version: 7,
  scope: "EG",
  methods: [
    route({ scope: "EG", priority: 1, provider: "fake", currency: "EGP", recurring: false }),
    route({ scope: "EG", priority: 2, provider: "manual", method: "instapay", currency: "EGP" }),
  ],
};

const call = (over: Partial<Parameters<typeof routedChoice>[0]> = {}) =>
  routedChoice({
    headers: new Headers({ "cf-ipcountry": "EG" }),
    explicit: null,
    shownCountry: "EG",
    amount: 500,
    currency: "EGP",
    recurring: false,
    audience: "guest",
    stopped: new Set(),
    provider: "fake",
    method: "card",
    ...over,
  });

describe("routedChoice: إعادة حلّ الطرق في الخادم", () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockResolvedValue({ data: published, error: null });
    vi.unstubAllEnvs();
  });

  it("يقرأ طرق دولة الكافل من الحافة أو اختياره، ويعيد الطريقة والنسخة", async () => {
    // المزوّد التجريبي لا يكون live، فالتحقّق يرفضه هنا كما في الإنتاج
    expect((await call()).ok).toBe(false);
    expect(rpc).toHaveBeenCalledWith("public_checkout_options", { _country: "EG" });
    await call({ explicit: "PK" });
    expect(rpc).toHaveBeenLastCalledWith("public_checkout_options", { _country: "PK" });
  });

  it("الحافة اقتراحٌ للعرض: توجّه فقط إن كانت الدولة المعروضة، ويُعاد مصدرها", async () => {
    const shown = await call({ provider: "manual", method: "instapay", audience: "account" });
    expect(shown).toMatchObject({ ok: true, country: "EG", source: "edge" });
    await call({ shownCountry: null });
    expect(rpc).toHaveBeenLastCalledWith("public_checkout_options", { _country: null });
    await call({ shownCountry: "PK" });
    expect(rpc).toHaveBeenLastCalledWith("public_checkout_options", { _country: null });
    const explicit = await call({
      explicit: "EG",
      shownCountry: null,
      provider: "manual",
      method: "instapay",
      audience: "account",
    });
    expect(explicit).toMatchObject({ ok: true, source: "explicit" });
  });

  it("الجاهزية ببيئة التحصيل الفعلية: test يقبل المزوّد التجريبي على طريق test وحده", async () => {
    vi.stubEnv("PAYMENTS_ENV", "test");
    vi.stubEnv("PAYMENTS_FAKE", "1");
    vi.stubEnv("PAYMENTS_FAKE_SECRET", "a-test-only-secret-1234");
    rpc.mockResolvedValue({
      data: {
        version: 8,
        methods: [
          route({ scope: "EG", priority: 1, provider: "fake", currency: "EGP", env: "test" }),
        ],
      },
      error: null,
    });
    expect((await call()).ok).toBe(true);
    vi.stubEnv("PAYMENTS_ENV", "live");
    expect((await call()).ok).toBe(false);
  });

  it("يقبل ما عُرض فقط: اليدوي للضيف مرفوض، ولصاحب الحساب مقبول بنسخته", async () => {
    expect((await call({ provider: "manual", method: "instapay" })).ok).toBe(false);
    const ok = await call({ provider: "manual", method: "instapay", audience: "account" });
    expect(ok).toMatchObject({ ok: true, version: 7, country: "EG" });
    expect(ok.ok && ok.option.method).toBe("instapay");
  });

  it("مزوّدٌ موقوف يُرفض حتى لو نُشرت طريقته", async () => {
    const res = await call({
      provider: "manual",
      method: "instapay",
      audience: "account",
      stopped: new Set(["manual"]),
    });
    expect(res.ok).toBe(false);
  });

  it("عملةٌ أو تكرارٌ لا تطابق الطريقة يُرفض، وتعذّر القراءة يرفض", async () => {
    expect(
      (await call({ provider: "manual", method: "instapay", audience: "account", currency: "USD" }))
        .ok,
    ).toBe(false);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    expect(await call({ provider: "manual", method: "instapay", audience: "account" })).toEqual({
      ok: false,
      reason: "routes_unavailable",
    });
  });
});
