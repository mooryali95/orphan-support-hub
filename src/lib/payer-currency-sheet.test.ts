import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { payCurrencyHint, withPayerCurrency } from "@/components/sponsorship/PayCurrency";
import { demoPayOptions } from "@/lib/pay-options";

const COPY = { payer: "عملة بلدك", noFx: "بلا تحويل" };

describe("عملة الدفع تتبع بلد الكافل لا بلد الطفل", () => {
  it("لا يُنسب أيّ خيار إلى بلد الطفل: التسوية والموحّدة بلا وسم", () => {
    expect(payCurrencyHint("operating", COPY)).toBeNull();
    expect(payCurrencyHint("unified", COPY)).toBeNull();
    expect(payCurrencyHint("need", COPY)).toBe("بلا تحويل");
    expect(payCurrencyHint("payer", COPY)).toBe("عملة بلدك");
    const src = readFileSync("src/components/sponsorship/PayCurrency.tsx", "utf8");
    expect(src).not.toMatch(/عملة بلد الطفل|Child's country currency|عملة الاحتياج/);
  });

  it("مريم في مصر: كافلٌ في أمريكا يرى الدولار افتراضاً موسوماً «عملة بلدك»", () => {
    const base = demoPayOptions("EG", "EUR");
    // USD here is the regional settlement currency, never presented as Egypt's
    expect(base.options.map((o) => o.currency)).toEqual(["EUR", "USD"]);
    const us = withPayerCurrency(base, "USD");
    expect(us.options).toEqual([
      { currency: "USD", kind: "payer" },
      { currency: "EUR", kind: "need" },
    ]);
    expect(us.needCurrency).toBe("EUR");
  });

  it("كافلٌ في منطقة اليورو: عملة بلده هي عملة الملفّ نفسها، أولاً", () => {
    const o = withPayerCurrency(demoPayOptions("EG", "EUR"), "eur");
    expect(o.options[0]).toEqual({ currency: "EUR", kind: "payer" });
  });

  it("عملة كافلٍ لا يُدفع بها (جنيه بلا سعر) أو مجهولة لا تغيّر شيئاً", () => {
    const base = demoPayOptions("EG", "EUR");
    expect(withPayerCurrency(base, "EGP")).toBe(base);
    expect(withPayerCurrency(base, null)).toBe(base);
    expect(base.options[0]).toEqual({ currency: "EUR", kind: "need" });
  });
});

describe("عملة الورقة تتبع دولة الكافل بالترتيب الكامل", async () => {
  const { resolvePayerCurrency, sheetPayCurrency } =
    await import("@/components/sponsorship/PayCurrency");
  const { resolvePayerCountry } = await import("@/lib/payer-country");
  const { localCurrencyOf } = await import("@/lib/local-currency");
  const run = (
    stored: string | null,
    server: { code: string | null; source: "account" | "edge" | "default" },
    explicit?: string | null,
  ) => {
    let asked = 0;
    return resolvePayerCurrency({
      explicit,
      stored,
      ask: async () => {
        asked++;
        return server;
      },
      localCurrencyOf,
      resolve: resolvePayerCountry,
    }).then((r) => ({ ...r, asked }));
  };

  it("الاختيار الصريح أوّلاً، ثم المحفوظ، ولا يُسأل الخادم", async () => {
    expect(await run("PK", { code: "EG", source: "edge" }, "LK")).toEqual({
      country: "LK",
      source: "explicit",
      currency: "LKR",
      asked: 0,
    });
    expect(await run("PK", { code: "EG", source: "edge" })).toEqual({
      country: "PK",
      source: "stored",
      currency: "PKR",
      asked: 0,
    });
  });

  it("بلا محفوظ: دولة الحساب ثم اقتراح الحافة من الخادم، ثم DEFAULT", async () => {
    expect(await run(null, { code: "SN", source: "account" })).toMatchObject({
      source: "account",
      currency: "XOF",
      asked: 1,
    });
    expect(await run(null, { code: "EG", source: "edge" })).toMatchObject({
      country: "EG",
      source: "edge",
      currency: "EGP",
    });
    expect(await run(null, { code: null, source: "default" })).toMatchObject({
      country: null,
      source: "default",
      currency: null,
    });
  });

  it("فشل السؤال = DEFAULT، لا تخمين", async () => {
    const r = await resolvePayerCurrency({
      stored: null,
      ask: () => Promise.reject(new Error("offline")),
      localCurrencyOf,
      resolve: resolvePayerCountry,
    });
    expect(r).toEqual({ country: null, source: "default", currency: null });
  });
});
