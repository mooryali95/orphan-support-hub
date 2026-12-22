import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { refusalText, TRANSFER_CODES_COPY as COPY } from "@/components/admin/transfers/codes";
import { HOLD_CODES, SETTLEMENT_ROW_CODES, TRANSFER_CODES } from "@/lib/transfers";

/** كلّ رفضٍ بكلماتٍ في اللغتين، ومعه ما يُفعل. وما تعيده القاعدة كلّه هنا، فلا رمزٌ يظهر لأحد. */
const say = (locale: "ar" | "en", code: string) =>
  refusalText(COPY[locale], code, {
    count: 3,
    currency: "USD",
    ...(code === "short_handover" ? { handed: 40, due: 50 } : { bank_amount: 950, total: 1000 }),
  });
const strings = (v: unknown): string[] =>
  typeof v === "string"
    ? [v]
    : typeof v === "function"
      ? [1, 2, 3, 11, 100].map((n) => String((v as (...a: unknown[]) => string)(n, "A", "B")))
      : v && typeof v === "object"
        ? Object.values(v).flatMap(strings)
        : [];

describe("رموز التحويل", () => {
  it.each(TRANSFER_CODES)("%s: ما حدث وما يُفعل، باللغتين", (code) => {
    const ar = say("ar", code);
    const en = say("en", code);
    for (const s of [ar.what, ar.next]) expect(s).toMatch(/[\u0621-\u064A].*[.؟]$/);
    for (const s of [en.what, en.next]) expect(s).toMatch(/^[A-Z0-9].*[.?]$/);
    if (code !== "failed") expect(ar.what).not.toBe(say("ar", "failed").what);
  });

  it("المبلغان والعدد في الجملة نفسها", () => {
    expect(say("ar", "amount_mismatch").what).toContain("950 USD");
    expect(say("ar", "amount_mismatch").what).toContain("1000 USD");
    expect(say("en", "short_handover").what).toBe("40 USD was handed over and 50 USD is due.");
    expect(say("ar", "line_changed").what).toContain("3 دفعات");
    expect(say("en", "rows_open").what).toContain("3 children");
  });

  it("رمزٌ لا نعرفه يُقال «تعذّر» ولا يُعرض", () => {
    for (const odd of ["weird_code", "toString", "__proto__"])
      expect(refusalText(COPY.ar, odd)).toEqual(refusalText(COPY.ar, "failed"));
  });

  it("أسباب الحجز وصفوف الكشف كاملةٌ باللغتين", () => {
    for (const l of ["ar", "en"] as const) {
      expect(Object.keys(COPY[l].hold).sort()).toEqual([...HOLD_CODES].sort());
      expect(Object.keys(COPY[l].row).sort()).toEqual([...SETTLEMENT_ROW_CODES].sort());
      expect(Object.keys(COPY[l].errors).sort()).toEqual([...TRANSFER_CODES].sort());
      for (const c of SETTLEMENT_ROW_CODES)
        if (c !== "created") expect(COPY[l].row[c].next, `${l} ${c}`).not.toBe("");
    }
  });

  it("لا شرطة في نصٍّ عربيّ، ولا رمزٌ خام، ولا مصطلحٌ تركناه", () => {
    for (const s of strings(COPY.ar)) {
      expect(s).not.toMatch(/[\u2013\u2014]|\s-\s/);
      expect(s).not.toMatch(/جهة الرعاية|متبرّع|ـ/);
    }
    for (const s of strings(COPY.en))
      expect(s).not.toMatch(/care organi[sz]ation|donor|[\u2013\u2014]/i);
  });

  it("كلّ رمزٍ تعيده دوالّ التحويل في القاعدة له نصّ", () => {
    const dir = "supabase/migrations";
    const sql = readdirSync(dir)
      .filter((f) => /^2026123020[23]|^20261230210/.test(f))
      .map((f) => readFileSync(`${dir}/${f}`, "utf8"))
      .join("\n");
    const found = new Set([...sql.matchAll(/transfer_no\('([a-z_]+)'/g)].map((m) => m[1] ?? ""));
    // دوالٌّ تعيد الرمز نصّاً ثم تلفّه غيرها بـ`transfer_no`.
    for (const fn of [
      "transfer_step_code",
      "transfer_people_code",
      "transfer_setting_code",
      "transfer_return_code",
      "transfer_confirmer_code",
      "transfer_turn_code",
    ]) {
      const at = sql.indexOf(`FUNCTION public.${fn}(`);
      expect(at, fn).toBeGreaterThan(0);
      const body = sql.slice(at, sql.indexOf("$$;", at));
      for (const m of body.matchAll(/(?:RETURN|THEN|ELSE)\s+'([a-z_]+)'/g)) found.add(m[1] ?? "");
    }
    expect(found.size).toBeGreaterThan(40);
    expect([...found].filter((c) => !(TRANSFER_CODES as readonly string[]).includes(c))).toEqual(
      [],
    );
  });
});
