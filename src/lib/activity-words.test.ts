import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { ACTIVITY_COPY as COPY, activityWords } from "./activity-words";

/**
 * كلّ فعلٍ تكتبه القاعدة في `audit_log` له كلماتٌ في اللغتين. يُقرأ من الهجرات نفسها، فمن أضاف فعلاً
 * بلا كلماتٍ أُمسك هنا لا حين يقرأ مديرٌ «disbursement.created».
 */
const sql = readdirSync("supabase/migrations")
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(`supabase/migrations/${f}`, "utf8").replace(/--.*$/gm, ""))
  .join("\n");

const LITERAL = /'([a-z_]+(?:\.[a-z_]+)?)'/g;
const actions = new Set<string>();
const things = new Set<string>();
/** ما يُركَّب من قرارٍ: «orphan.access_» || _decision. */
const built = new Set<string>();
for (const m of sql.matchAll(
  /write_audit\(\s*(CASE[\s\S]*?END|'[^']*'(?:\s*\|\|)?[^,]*),\s*('[a-z_]+')/g,
)) {
  things.add(m[2]!.slice(1, -1));
  if (m[1]!.includes("||")) built.add(/'([^']*)'/.exec(m[1]!)![1]!);
  else for (const x of m[1]!.matchAll(LITERAL)) actions.add(x[1]!);
}
for (const m of sql.matchAll(
  /INSERT INTO public\.audit_log\s*\(actor_id, action, entity, entity_id, meta\)\s*(?:VALUES\s*\(|SELECT)\s*[^,]+,\s*'([^']+)',\s*'([^']+)'/g,
)) {
  actions.add(m[1]!);
  things.add(m[2]!);
}
const DECISIONS: Record<string, string[]> = {
  "orphan.access_": ["approved", "rejected"],
  "orphan.edit_": ["approved", "rejected"],
  "enrollment_role.": ["approved", "rejected"],
  "orphan.": ["approved", "rejected", "under_review"],
  "report.": ["approved", "rejected"],
  "organization.": ["approved", "rejected", "suspended"],
  "charge_hold.": ["wait", "refund", "send"],
  "bank_refund.": ["confirm", "reject"],
  "staff_duty.": ["grant_ask", "revoke_ask", "grant", "revoke", "rejected", "withdrawn"],
};

describe.each(["ar", "en"] as const)("كلمات سجلّ الأفعال: %s", (locale) => {
  const c = COPY[locale];
  const w = activityWords(c as (typeof COPY)["ar"]);

  it("كلّ فعلٍ وكيانٍ في الهجرات له كلمات", () => {
    expect(actions.size).toBeGreaterThan(50);
    expect([...actions].filter((a) => !Object.hasOwn(c.actions, a))).toEqual([]);
    expect([...things].filter((a) => !Object.hasOwn(c.things, a))).toEqual([]);
  });

  it("وما يُركَّب من قرارٍ له كلمةٌ لكلّ قرار", () => {
    expect([...built].filter((b) => !DECISIONS[b])).toEqual([]);
    const all = Object.entries(DECISIONS).flatMap(([b, d]) => d.map((x) => b + x));
    expect(all.filter((a) => !Object.hasOwn(c.actions, a))).toEqual([]);
  });

  it("لا رمز يُعرض، ولو لم يُعرف الفعل", () => {
    expect(w.action("never.seen_before")).toBe(c.unknown);
    expect(w.thing("never_seen")).toBe(c.unknownThing);
    expect(w.action("toString")).toBe(c.unknown);
    const said = [
      ...Object.values(c.actions),
      ...Object.values(c.things),
      ...Object.values(c.keys),
    ];
    expect(said.filter((s) => /[_.–—]|\s-\s/.test(s))).toEqual([]);
    if (locale === "ar") expect(said.filter((s) => /[a-z]/i.test(s))).toEqual([]);
  });
});

it("اللغتان على المفاتيح نفسها", () => {
  for (const k of ["actions", "things", "keys", "values"] as const)
    expect(Object.keys(COPY.en[k])).toEqual(Object.keys(COPY.ar[k]));
});

/** الشاشتان تقرآن هذا المصدر، ولا تعرض إحداهما الرمز. */
it("سجلّ القرارات وسجلّ التدقيق يقرآن الكلمات من هنا", () => {
  for (const f of ["decisions/DecisionTimeline", "governance/AuditLogViewer"])
    expect(readFileSync(`src/components/admin/${f}.tsx`, "utf8"), f).toContain("useActivityWords");
  const audit = readFileSync("src/components/admin/governance/AuditLogViewer.tsx", "utf8");
  expect(audit).not.toMatch(/\{r\.action\}|\{r\.code \?\? r\.entity\}|>\s*\{a\}\s*</);
});
