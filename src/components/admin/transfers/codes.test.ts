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
    expect(say("en", "rows_open").what).toBe("3 handovers are not settled yet.");
    expect(say("ar", "rows_open").what).toBe("بقيت 3 تسليمات لم تُحسم.");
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
      .filter((f) => /^2026123020[23]|^20261230210|^20261230400000/.test(f))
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
      "transfer_recorder_code",
      "transfer_undo_code",
      "transfer_lift_blocked",
    ]) {
      const at = sql.indexOf(`FUNCTION public.${fn}(`);
      expect(at, fn).toBeGreaterThan(0);
      const body = sql.slice(at, sql.indexOf("$$;", at));
      for (const m of body.matchAll(/(?:RETURN|THEN|ELSE)\s+'([a-z_]+)'/g)) found.add(m[1] ?? "");
    }
    // وطلبُ القرار من جديد يُضغط من «المحجوز» وإن كانت دالّته في ملفّ الحجز.
    const stop = readFileSync(`${dir}/20261230300000_charge_stop.sql`, "utf8");
    const ask = stop.slice(stop.indexOf("FUNCTION public.admin_refund_ask_again("));
    for (const m of ask.slice(0, ask.indexOf("$$;")).matchAll(/transfer_no\('([a-z_]+)'/g))
      found.add(m[1] ?? "");
    // وما تعرضه القائمة طريقاً لوعدٍ بالرد هو ما يجيب به ذلك الطلب: من دالّةٍ واحدة.
    const ways = stop.slice(stop.indexOf("FUNCTION public.refund_ways("));
    for (const m of ways.slice(0, ways.indexOf("$$;")).matchAll(/(?:THEN|ELSE) '([a-z_]+)'/g))
      if (m[1] !== "ask") found.add(m[1] ?? "");
    for (const code of ["already_asked", "refund_told", "refund_only", "refund_disputed"])
      expect(found).toContain(code);
    expect(found.size).toBeGreaterThan(40);
    expect([...found].filter((c) => !(TRANSFER_CODES as readonly string[]).includes(c))).toEqual(
      [],
    );
  });

  // سببٌ بلا كلمةٍ يُعدّ في «ليست جاهزة» ولا يُقال، فيبقى عددٌ بلا تفسير.
  it("كلّ حكمٍ على دفعةٍ خارج التحويل، وكلّ جوابٍ عن صفٍّ في الكشف، له كلمته", () => {
    const at = (file: string, from: string, to: string) => {
      const sql = readFileSync(`supabase/migrations/${file}`, "utf8");
      const a = sql.indexOf(from);
      expect(a, from).toBeGreaterThan(0);
      return sql.slice(a, sql.indexOf(to, a));
    };
    const words = (sql: string, re: RegExp) => [...sql.matchAll(re)].map((m) => m[1] ?? "");
    const batches = "20261230202000_transfer_batches.sql";
    const reasons = words(
      at("20261230201000_transfer_readers.sql", "SELECT s.fund_state, CASE", "END AS reason) j"),
      /THEN '([a-z_]+)'/g,
    );
    // كلّ حكمٍ سابقٍ باقٍ في الجواب الواحد: نقصُ واحدٍ يعني أن دفعةً صارت بلا سبب.
    expect([...new Set(reasons)].sort()).toEqual(
      ["before_start", "no_setting", "refunded", "disputed", "held", "refund_due"]
        .concat(["org_not_approved", "child_frozen", "child_left", "in_fund", "part_in_fund"])
        .concat(["not_settled", "nothing_left", "moved_unsettled"])
        .sort(),
    );
    const verdicts = new Set([
      ...reasons,
      ...words(
        at(batches, "FUNCTION public.transfer_batches_list(", "$$;"),
        /THEN '([a-z_]+)' END AS code/g,
      ),
    ]);
    verdicts.delete("held"); // يُعرض سبب الحجز نفسه
    expect(verdicts).toContain("return_short");
    expect([...verdicts].filter((v) => !(HOLD_CODES as readonly string[]).includes(v))).toEqual([]);
    const rows = words(
      at(batches, "FUNCTION public.transfer_settlement_import(", "END $$;"),
      /_code := '([a-z_]+)'/g,
    );
    expect(rows).toContain("person_is_org");
    expect(rows.filter((c) => !(SETTLEMENT_ROW_CODES as readonly string[]).includes(c))).toEqual(
      [],
    );
  });
});
