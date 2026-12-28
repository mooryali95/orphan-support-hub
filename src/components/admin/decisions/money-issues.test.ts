import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { refusedClose } from "@/lib/inbox.functions";

import { CLOSES_ITSELF, MONEY_ISSUE_COPY } from "./money-issues";

/** آخر ما كتبته الهجرات بهذا النمط: القيد والقائمة يُعاد تعريفهما، والأخير هو الجاري. */
const last = (pattern: RegExp) =>
  readdirSync("supabase/migrations")
    .sort()
    .flatMap((f) => [...readFileSync(`supabase/migrations/${f}`, "utf8").matchAll(pattern)])
    .at(-1)![1]!;
const names = (sql: string) => [...sql.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);

/** الأنواع كما يحصرها قيد القاعدة نفسه. لبند الاحتجاز ولمبلغٍ يُردّ لوحاهما، فلا يقرآن من هنا. */
const stored = names(last(/money_issues_kind_check CHECK \(kind IN \(([\s\S]*?)\)\);/g)).filter(
  (k) => k !== "charge_held_month" && k !== "refund_due",
);
/** وما تقسمه القاعدة منها بحاله (`money_issue_shown`)، ويُفحص حيث يُحسب: CS-35 وCS-37. */
const shown = ["charge_stop_lifted_quiet", "charge_stop_lifted_told", "refund_twice_disputed"];
const kinds = [...stored, ...shown];

it("قائمةُ ما يُغلق وحده هي قائمةُ ما ترفض القاعدة إغلاقه باليد", () => {
  const sql = last(
    /CREATE (?:OR REPLACE )?FUNCTION public\.money_issue_closes_itself\(\)[\s\S]*?\$fn\$([\s\S]*?)\$fn\$/g,
  );
  expect([...CLOSES_ITSELF].sort()).toEqual(names(sql).sort());
});

it("ما تقسمه القاعدة بحاله هو ما له شرحٌ هنا، ورفضُ الإغلاق يُقال بسببه", () => {
  const sql = last(/CREATE FUNCTION public\.money_issue_shown\(([\s\S]*?)\$fn\$;/g);
  const lifted = last(/CREATE FUNCTION public\.charge_stop_lifted\(([\s\S]*?)\$fn\$;/g);
  const made = [
    ...[...lifted.matchAll(/(?:THEN|ELSE) '([a-z]+)'/g)].map((m) => `charge_stop_lifted_${m[1]}`),
    ...[...sql.matchAll(/THEN '(_[a-z]+)'/g)].map((m) => `refund_twice${m[1]}`),
  ];
  expect(made.sort()).toEqual([...shown].sort());
  const said = (code: string, message = "") => refusedClose({ code, message });
  expect([said("P0002"), said("22023", "not_an_open_dispute"), said("55000")]).toEqual([
    "gone",
    "gone",
    "changed",
  ]);
  expect([said("22023", "stale_view"), said("22023")]).toEqual(["stale_view", null]);
});

describe.each(["ar", "en"] as const)("شرح البند المالي (%s)", (lang) => {
  const c = MONEY_ISSUE_COPY[lang];

  it("كلّ نوعٍ له شرحُه هو، لا شرحٌ عامّ ولا شرحُ غيره", () => {
    expect(kinds.length).toBeGreaterThan(12);
    expect(kinds.filter((k) => !c.help[k])).toEqual([]);
    const said = kinds.map((k) => c.help[k]!);
    expect(new Set(said).size).toBe(said.length);
    expect(said).not.toContain(c.unknown);
  });

  it("«يُغلق وحده» لا تُقال إلا لما لا يُغلق باليد، ولا يُطلب فيه أن يُكتب ما فُعل", () => {
    const itself = lang === "ar" ? /(يُغلق|أُغلق) البند وحده/ : /closes by itself/;
    const write = lang === "ar" ? /اكتب|فأغلق البند/ : /write what|close the item/i;
    for (const k of kinds) {
      expect([k, itself.test(c.help[k]!)]).toEqual([k, CLOSES_ITSELF.has(k)]);
      expect([k, write.test(c.help[k]!)]).toEqual([k, !CLOSES_ITSELF.has(k)]);
    }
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
