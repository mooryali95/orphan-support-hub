import { describe, expect, it } from "vitest";

import { edgeCountry, localCurrencyOf, resolvePayerCountry } from "@/lib/payer-country";
import { resolveCheckoutOptions, routeWarnings, type RouteRow } from "@/lib/payment-routes";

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
