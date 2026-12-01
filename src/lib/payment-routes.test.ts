import { describe, expect, it } from "vitest";

import { LOCAL_PRESETS, localDefaultAmount, localPresets } from "@/lib/local-presets";
import { choosePayerCountry, edgeCountry, resolvePayerCountry } from "@/lib/payer-country";
import { localCurrencyOf } from "@/lib/local-currency";
import {
  resolveCheckoutOptions,
  routeWarnings,
  verifyRouteChoice,
  type RouteRow,
} from "@/lib/payment-routes";

const GUEST_AMOUNT_CAP = 1000; // يطابق guest_amount_cap() و GUEST_AMOUNT_CAP في guest-checkout

const row = (
  r: Partial<RouteRow> & Pick<RouteRow, "scope" | "priority" | "provider">,
): RouteRow => ({
  method: "card",
  label_ar: "بطاقة",
  label_en: "Card",
  currency: "USD",
  min: null,
  max: null,
  recurring: true,
  ...r,
});

const ROUTES: RouteRow[] = [
  row({ scope: "DEFAULT", priority: 1, provider: "creem" }),
  row({ scope: "DEFAULT", priority: 2, provider: "manual", method: "bank", recurring: false }),
  row({ scope: "EG", priority: 1, provider: "paymob", currency: "EGP" }),
  row({
    scope: "EG",
    priority: 2,
    provider: "manual",
    method: "instapay",
    currency: "EGP",
    recurring: false,
    max: 50000,
  }),
  row({ scope: "EG", priority: 3, provider: "creem", min: 10 }),
  row({ scope: "US", priority: 1, provider: "stripe" }),
  row({ scope: "US", priority: 2, provider: "creem", max: 1000 }),
  row({ scope: "US", priority: 3, provider: "paypal" }),
  row({ scope: "US", priority: 4, provider: "manual", recurring: false }),
];
const ready = (p: string) => p !== "stripe" && p !== "paypal";
const base = { routes: ROUTES, amount: 50, currency: "USD", recurring: false, ready };

describe("resolveCheckoutOptions", () => {
  it("مصر بالجنيه: paymob أوّلاً، وInstaPay للدفعة الواحدة فقط", () => {
    const one = resolveCheckoutOptions({
      ...base,
      ready: () => true,
      country: "EG",
      currency: "EGP",
      amount: 500,
    });
    expect(one.scope).toBe("EG");
    expect(one.featured.map((o) => o.method)).toEqual(["card", "instapay"]);
    const monthly = resolveCheckoutOptions({
      ...base,
      ready: () => true,
      country: "EG",
      currency: "EGP",
      amount: 500,
      recurring: true,
    });
    expect(monthly.featured.map((o) => o.provider)).toEqual(["paymob"]);
    expect(monthly.excluded.find((e) => e.route.method === "instapay")?.reason).toBe(
      "not_recurring",
    );
  });

  it("لا تحويل صامت للعملة: طريقة بعملةٍ أخرى تُستبعد بسببها", () => {
    const r = resolveCheckoutOptions({ ...base, country: "EG" });
    expect(r.scope).toBe("EG");
    expect(r.featured.map((o) => o.provider)).toEqual(["creem"]);
    expect(r.featured.every((o) => o.currency === "USD")).toBe(true);
    expect(r.excluded.filter((e) => e.reason === "currency")).toHaveLength(2);
  });

  it("مبلغ فوق الحدّ أو دونه يُستبعد", () => {
    const high = resolveCheckoutOptions({
      ...base,
      ready: () => true,
      country: "EG",
      currency: "EGP",
      amount: 60000,
    });
    expect(high.excluded.find((e) => e.route.method === "instapay")?.reason).toBe("above_max");
    const low = resolveCheckoutOptions({ ...base, country: "EG", amount: 5 });
    expect(low.excluded.find((e) => e.route.provider === "creem")?.reason).toBe("below_min");
    expect(low.scope).toBe("DEFAULT");
  });

  it("دولة بلا قاعدة ترث DEFAULT، والمزوّد غير المهيّأ أو الموقوف يُتخطّى", () => {
    expect(resolveCheckoutOptions({ ...base, country: "PK" }).scope).toBe("DEFAULT");
    expect(resolveCheckoutOptions({ ...base, country: null }).scope).toBe("DEFAULT");
    const us = resolveCheckoutOptions({ ...base, country: "US" });
    expect(us.featured.map((o) => o.provider)).toEqual(["creem", "manual"]);
    const stopped = resolveCheckoutOptions({
      ...base,
      country: "US",
      routes: ROUTES.map((r) => (r.provider === "creem" ? { ...r, stopped: true } : r)),
    });
    expect(stopped.featured.map((o) => o.provider)).toEqual(["manual"]);
  });

  it("ثلاث مميّزة والباقي «طرق أخرى» بترتيب المشرف", () => {
    const r = resolveCheckoutOptions({ ...base, ready: () => true, country: "US" });
    expect(r.featured.map((o) => o.provider)).toEqual(["stripe", "creem", "paypal"]);
    expect(r.others.map((o) => o.provider)).toEqual(["manual"]);
  });

  it("طرق الاختبار لا تظهر في live", () => {
    const r = resolveCheckoutOptions({
      ...base,
      ready: () => true,
      country: "US",
      routes: [row({ scope: "US", priority: 1, provider: "fake", env: "test" }), ...ROUTES],
    });
    expect(r.featured[0]?.provider).toBe("stripe");
    expect(r.excluded[0]?.reason).toBe("wrong_env");
  });
});

describe("routeWarnings", () => {
  it("ينبّه لغياب الشهري والمزوّد غير المهيّأ وغياب الافتراضي", () => {
    const w = routeWarnings(
      [row({ scope: "EG", priority: 1, provider: "stripe", recurring: false })],
      ready,
    );
    expect(w).toEqual([
      { kind: "no_default" },
      { kind: "no_recurring", scope: "EG" },
      { kind: "not_ready_live", scope: "EG", provider: "stripe" },
    ]);
  });
});

describe("دولة الكافل", () => {
  it("الصريح ثم المحفوظ ثم الحساب ثم الحافة ثم DEFAULT", () => {
    expect(resolvePayerCountry({ explicit: "eg", edge: "US" })).toEqual({
      code: "EG",
      source: "explicit",
    });
    expect(resolvePayerCountry({ stored: "SA", account: "AE", edge: "US" }).source).toBe("stored");
    expect(resolvePayerCountry({ account: "AE", edge: "US" }).code).toBe("AE");
    expect(resolvePayerCountry({ edge: "US" })).toEqual({ code: "US", source: "edge" });
    expect(resolvePayerCountry({ edge: "XX" })).toEqual({ code: null, source: "default" });
  });

  it("ترويسة الحافة: Cloudflare ثم Vercel، وتُهمل القيم المجهولة", () => {
    expect(edgeCountry(new Headers({ "cf-ipcountry": "T1", "x-vercel-ip-country": "eg" }))).toBe(
      "EG",
    );
    expect(edgeCountry(new Headers())).toBeNull();
  });

  it("العملة المحلية للعرض فقط", () => {
    expect(localCurrencyOf("EG")).toBe("EGP");
    expect(localCurrencyOf("ZZ")).toBeNull();
  });
});

describe("فرض التوجيه", () => {
  it("الضيف لا يرى التحويل اليدوي، وصاحب الحساب يراه", () => {
    const guest = resolveCheckoutOptions({ ...base, country: "PK", audience: "guest" });
    expect([...guest.featured, ...guest.others].map((o) => o.provider)).toEqual(["creem"]);
    expect(guest.excluded.some((e) => e.reason === "manual_needs_account")).toBe(true);
    const account = resolveCheckoutOptions({ ...base, country: "PK" });
    expect(account.featured.map((o) => o.provider)).toEqual(["creem", "manual"]);
  });

  it("الخادم يقبل المعروض وحده، ولا يرجع إلى مزوّدٍ آخر", () => {
    const input = { ...base, ready: () => true, country: "EG", currency: "EGP", amount: 500 };
    expect(verifyRouteChoice(input, { provider: "paymob", method: "card" })).toMatchObject({
      ok: true,
      scope: "EG",
    });
    // طريقةٌ بعملةٍ أخرى، أو مزوّدٌ غير منشور، أو يدويٌّ للضيف: مرفوض
    expect(
      verifyRouteChoice(
        { ...input, currency: "USD", amount: 50 },
        { provider: "paymob", method: "card" },
      ).ok,
    ).toBe(false);
    expect(verifyRouteChoice(input, { provider: "stripe", method: "card" }).ok).toBe(false);
    expect(
      verifyRouteChoice({ ...input, audience: "guest" }, { provider: "manual", method: "instapay" })
        .ok,
    ).toBe(false);
    // الطريقة جزءٌ من الاختيار: المزوّد نفسه بطريقةٍ غير منشورة مرفوض
    expect(verifyRouteChoice(input, { provider: "paymob", method: "wallet" }).ok).toBe(false);
  });

  it("الشهري يستبعد ما لا يتكرّر في التحقّق أيضاً", () => {
    const input = { ...base, ready: () => true, country: "EG", currency: "EGP", amount: 500 };
    expect(
      verifyRouteChoice({ ...input, recurring: true }, { provider: "manual", method: "instapay" })
        .ok,
    ).toBe(false);
    expect(verifyRouteChoice(input, { provider: "manual", method: "instapay" }).ok).toBe(true);
  });

  it("مزوّدٌ موقوف أو غير جاهز لا يُقبل", () => {
    const input = { ...base, country: "US", ready: (p: string) => p !== "creem" };
    expect(verifyRouteChoice(input, { provider: "creem", method: "card" }).ok).toBe(false);
    const stopped = ROUTES.map((r) => (r.provider === "paymob" ? { ...r, stopped: true } : r));
    expect(
      verifyRouteChoice(
        {
          ...base,
          routes: stopped,
          ready: () => true,
          country: "EG",
          currency: "EGP",
          amount: 500,
        },
        { provider: "paymob", method: "card" },
      ).ok,
    ).toBe(false);
  });

  it("مصر: الجنيه مقترحٌ عملةً للتعهّد، وعملات الطرق كلّها معروضة للتبديل", () => {
    const out = resolveCheckoutOptions({
      ...base,
      ready: () => true,
      country: "EG",
      localCurrency: localCurrencyOf("EG"),
    });
    // بالدولار تُعرض طرق الدولار، والجنيه لا يختفي: يبقى في قائمة التبديل
    expect(out.featured.every((o) => o.currency === "USD")).toBe(true);
    expect(out.currencies).toEqual(["EGP", "USD"]);
    expect(out.suggestedCurrency).toBe("EGP");
    const us = resolveCheckoutOptions({ ...base, country: "US", localCurrency: "USD" });
    expect(us.suggestedCurrency).toBe("USD");
    const pk = resolveCheckoutOptions({ ...base, country: "PK", localCurrency: "PKR" });
    expect(pk.suggestedCurrency).toBeNull();
  });

  it("«بلدٌ آخر» يمسح المحفوظ والصريح معاً", () => {
    expect(choosePayerCountry({ explicit: null, stored: "EG" }, null)).toEqual({
      explicit: null,
      stored: null,
    });
    expect(choosePayerCountry({ explicit: null, stored: "EG" }, "pk")).toEqual({
      explicit: "PK",
      stored: "EG",
    });
  });

  it("مبالغ بعملة بلد الكافل مستديرة وتحت حدّ الضيف", () => {
    expect(localPresets("EGP")).toEqual([250, 500, 1000]);
    expect(localDefaultAmount("egp")).toBe(500);
    expect(localPresets("XYZ")).toBeNull();
    for (const set of Object.values(LOCAL_PRESETS)) {
      for (const v of set) expect(v).toBeLessThanOrEqual(GUEST_AMOUNT_CAP);
    }
  });
});

describe("محرّر الطرق: التعديل غير المحفوظ", async () => {
  const { routesDirty } = await import("@/lib/payment-routes");
  const r = {
    scope: "EG",
    priority: 1,
    provider: "creem",
    method: "card",
    label_ar: "بطاقة",
    label_en: "Card",
    currency: "EGP",
    min: null,
    max: null,
    recurring: false,
  };
  it("يكشف تغيير الحقل والترتيب والإضافة، ويتجاهل الأولوية المحسوبة", () => {
    expect(routesDirty([r], [{ ...r, priority: 3 }])).toBe(false);
    expect(routesDirty([{ ...r, currency: "USD" }], [r])).toBe(true);
    expect(routesDirty([r, { ...r, method: "wallet" }], [{ ...r, method: "wallet" }, r])).toBe(
      true,
    );
    expect(routesDirty([r, r], [r])).toBe(true);
  });
});
