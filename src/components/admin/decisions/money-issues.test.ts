import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { moneyIssueKind, refusedClose } from "@/lib/inbox.functions";

import { CLOSES_ITSELF, MONEY_ISSUE_COPY } from "./money-issues";

/** آخر ما كتبته الهجرات بهذا النمط: القيد والقائمة يُعاد تعريفهما، والأخير هو الجاري. */
const last = (pattern: RegExp) =>
  readdirSync("supabase/migrations")
    .sort()
    .flatMap((f) => [...readFileSync(`supabase/migrations/${f}`, "utf8").matchAll(pattern)])
    .at(-1)![1]!;
const names = (sql: string) => [...sql.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);

/** الأنواع كما يحصرها قيد القاعدة نفسه. لبند الاحتجاز لوحُه، فلا يقرأ من هنا. */
const stored = names(last(/money_issues_kind_check CHECK \(kind IN \(([\s\S]*?)\)\);/g)).filter(
  (k) => k !== "charge_held_month",
);
/** وما تقسمه الشاشة منها بحاله (`moneyIssueKind`). */
const shown = ["charge_stop_lifted_quiet", "charge_stop_lifted_told", "refund_twice_disputed"];
const kinds = [...stored, ...shown];

it("قائمةُ ما يُغلق وحده هي قائمةُ ما ترفض القاعدة إغلاقه باليد", () => {
  const sql = last(
    /CREATE (?:OR REPLACE )?FUNCTION public\.money_issue_closes_itself\(\)[\s\S]*?\$fn\$([\s\S]*?)\$fn\$/g,
  );
  expect([...CLOSES_ITSELF].sort()).toEqual(names(sql).sort());
});

it("نوع البند كما يُعرض: ما وصل بتحويل، وما زال سببُ إيقافه، وما خرج مرّتين بمنازعة", () => {
  const kind = (kind: string, provider: string | null = "creem", detail: unknown = {}) =>
    moneyIssueKind({ kind, provider, detail });
  expect(kind("refund_due")).toBe("refund_due");
  expect(kind("refund_due", "manual")).toBe("bank_refund_due");
  expect(kind("charge_stop_failed", "creem", null)).toBe("charge_stop_failed");
  expect(kind("charge_stop_failed", "creem", { lifted: "quiet" })).toBe("charge_stop_lifted_quiet");
  expect(kind("charge_stop_failed", "creem", { lifted: "told" })).toBe("charge_stop_lifted_told");
  expect(kind("refund_twice", "creem", { over: { "evt:1": 20 } })).toBe("refund_twice");
  expect(kind("refund_twice", "creem", { over: { dispute: 50 } })).toBe("refund_twice_disputed");
  expect([refusedClose("P0002"), refusedClose("55000"), refusedClose("22023")]).toEqual([
    "gone",
    "changed",
    null,
  ]);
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
