import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MONEY_ISSUE_COPY } from "./money-issues";

/** الأنواع كما يحصرها قيد القاعدة نفسه. لبند الاحتجاز لوحُه، فلا يقرأ من هنا. */
const sql = readFileSync("supabase/migrations/20261230300000_charge_stop.sql", "utf8");
const check = sql.match(/money_issues_kind_check CHECK \(kind IN \(([\s\S]*?)\)\);/)![1]!;
const kinds = [...check.matchAll(/'([a-z_]+)'/g)]
  .map((m) => m[1]!)
  .filter((k) => k !== "charge_held_month");

describe.each(["ar", "en"] as const)("شرح البند المالي (%s)", (lang) => {
  const c = MONEY_ISSUE_COPY[lang];

  it("كلّ نوعٍ له شرحُه هو، لا شرحٌ عامّ ولا شرحُ غيره", () => {
    expect(kinds.length).toBeGreaterThan(12);
    expect(kinds.filter((k) => !c.help[k])).toEqual([]);
    const said = kinds.map((k) => c.help[k]!);
    expect(new Set(said).size).toBe(said.length);
    expect(said).not.toContain(c.unknown);
  });

  it("خروج الطفل لا يُقال عنه خصمٌ خاطئ، ولا يُدعى فيه إلى الرد", () => {
    expect(c.help["child_exit"]).toMatch(lang === "ar" ? /توقّف/ : /has stopped/);
    expect(c.help["child_exit"]).not.toMatch(lang === "ar" ? /رُدّه من لوحة/ : /Refund it on/);
  });

  it("ولا يُرسَل المدير إلى زرّ إنهاءٍ ليس في الإدارة", () => {
    expect(c.help["payment_refunded"]).toMatch(
      lang === "ar" ? /لوحة المزوّد/ : /provider's dashboard/,
    );
  });

  it("بلا شرطةٍ ولا فاصلةٍ منقوطة لاتينية في الكلام", () => {
    for (const x of Object.values(c.help)) expect(x).not.toMatch(/[\u2013\u2014;]|\s-\s/);
  });
});
