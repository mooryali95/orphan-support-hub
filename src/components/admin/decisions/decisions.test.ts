import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261230300000_charge_stop.sql", "utf8");
const inbox = readFileSync("src/components/admin/DecisionInbox.tsx", "utf8");
const body = (fn: string) => {
  const at = sql.indexOf(`FUNCTION public.${fn}(`);
  expect(at, fn).toBeGreaterThan(0);
  return sql.slice(at, sql.indexOf("$$;", at));
};

/** كلّ رفضٍ تعيده القاعدة لقرارٍ في الصندوق له جملةٌ في اللغتين، فلا يقرأ المدير «تعذّر» لسببٍ معروف. */
describe.each([
  [
    "ChargeHoldDecision",
    ["admin_charge_hold_context", "admin_charge_hold_decide", "charge_hold_moot"],
  ],
  [
    "BankRefundDecision",
    [
      "admin_bank_refund_context",
      "admin_bank_refund_record",
      "admin_bank_refund_decide",
      "bank_refund_target",
    ],
  ],
])("%s", (name, fns) => {
  const source = readFileSync(`src/components/admin/decisions/${name}.tsx`, "utf8");
  const spoken = [...source.matchAll(/errors: \{([\s\S]*?)\} as Record/g)].map((m) => m[1]!);
  const codes = new Set(["not_authorised", "mfa_required"]);
  for (const fn of fns)
    // `charge_hold_moot` تعيد الرمز نصّاً يلفّه من يناديها.
    for (const m of body(fn).matchAll(
      fn === "charge_hold_moot" ? /THEN '([a-z_]+)'/g : /transfer_no\('([a-z_]+)'/g,
    ))
      codes.add(m[1]!);

  it("كلّ رمزٍ له نصٌّ في العربية والإنجليزية", () => {
    expect(codes.size).toBeGreaterThan(8);
    expect(spoken).toHaveLength(2);
    for (const text of spoken)
      expect([...codes].filter((c) => !new RegExp(`\\b${c}:`).test(text))).toEqual([]);
  });

  it("لا شرطة في ما يُقرأ، وله بابٌ في الصندوق", () => {
    for (const m of source.matchAll(/"([^"\n]*)"|`([^`]*)`/g))
      expect(m[1] ?? m[2]).not.toMatch(/[\u2013\u2014]|\s-\s/);
    expect(inbox).toContain(`<${name} `);
  });
});
