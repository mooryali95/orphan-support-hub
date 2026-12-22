import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { KILL_COPY } from "@/components/admin/data/sources/KillSwitches";
import { SOURCES_COPY } from "@/components/admin/data/sources-copy";
import { SOURCES_ERRORS_COPY } from "@/components/admin/data/sources-errors.copy";
import { EXIT_COPY } from "@/components/sponsorship/ChildExitNote";
import { FREEZE_CODES } from "@/lib/kill-switch.functions";
import { FILE_NOTES_COPY } from "@/components/org/OrgFileNotes";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const json = (v: unknown) => JSON.stringify(v);
/** نصوص مكوّنٍ بلغتيه، من تعريفه. */
const copyOfFile = (p: string) => {
  const src = read(p);
  const i = src.indexOf("defineCopy(");
  return src.slice(i, src.indexOf("\n});", i));
};
const FROZEN = /مجم[َّ]*د|تجميد|جمّدت|frozen|froze\b|freeze/i;

describe("من يقرأ ماذا عن ملفٍّ موقوف", () => {
  it("فريق الدولة يقرأ «لا يستقبل خبراً الآن»، ولا يقرأ التجميد ولا أنّ تنبيهاً وراءه", () => {
    const updates = copyOfFile("src/components/admin/data/sources/ChildUpdatesCard.tsx");
    // أسماء المفاتيح رموزٌ؛ ما بعدها هو ما يُقرأ
    const said = updates.replace(/\b(frozen|frozenNote|orphan_frozen):/g, "");
    expect(said).not.toMatch(FROZEN);
    expect(updates.match(/لا يستقبل خبراً الآن/g)).toHaveLength(3);
    expect(updates.match(/not taking updates now/gi)).toHaveLength(3);
    for (const l of [SOURCES_ERRORS_COPY.ar, SOURCES_ERRORS_COPY.en])
      expect(l.errors["orphan_frozen"]).not.toMatch(FROZEN);
    expect(SOURCES_ERRORS_COPY.ar.errors["orphan_frozen"]).toContain("لا يستقبل خبراً الآن");
    expect(SOURCES_COPY.ar.trust.flagged).toBe("قيد المراجعة");
    expect(SOURCES_COPY.en.trust.flagged).toBe("Under review");
    expect(SOURCES_COPY.ar.trustHint.flagged).not.toMatch(/تنبيه|تلاعب|مجم|تجميد/);
    expect(SOURCES_COPY.en.trustHint.flagged).not.toMatch(/alert|tamper|fr[eo]+ze/i);
  });

  it("شاشة التجميد ترسل الرمز، وتخفي الملاحظة والرفع عمّن لا يحقّ له، ولا تعلّم أحداً القراءة", () => {
    const src = read("src/components/admin/data/sources/KillSwitches.tsx");
    expect(src).toContain("write({ data: { orphan: id, frozen, reason, code } })");
    expect(read("src/lib/kill-switch.functions.ts")).toContain("_code: data.code");
    expect(src).toMatch(/\{frozen\.reason && \(/);
    expect(src).toMatch(/\{frozen\.can_lift \? \(/);
    expect(FREEZE_CODES).toEqual(["review", "documents", "safeguarding"]);
    for (const l of [KILL_COPY.ar, KILL_COPY.en]) {
      expect(Object.keys(l.codes)).toEqual([...FREEZE_CODES]);
      expect(l.errors["officer_only"]).toBe(l.officerLifts);
      // لا جملة تقول إنّ «قيد المراجعة» قد تعني حماية
      const { codes, errors: _errors, ...rest } = l;
      for (const line of Object.values(rest).filter((v): v is string => typeof v === "string"))
        expect(line.includes(codes.review) && line.includes(codes.safeguarding)).toBe(false);
    }
  });

  it("صفحة الكافل تقول إنّ الملفّ قيد المراجعة، ولا تقول شيئاً عن استمرار الكفالة", () => {
    const page = copyOfFile("src/components/sponsorship/SponsorshipChildPage.tsx");
    expect(page).toContain('underReview: "ملفّ الطفل قيد المراجعة لدينا."');
    expect(page).toContain(`underReview: "We are reviewing this child's file."`);
    expect(page).not.toMatch(/مستمرّة|مراجعةٍ? دورية|routine review|sponsorship continues/);
  });

  it("سبب خروج الطفل جملةٌ لكلّ رمزٍ في الصفحة وحدها، بلا وعدٍ ولا شرطة", () => {
    const codes = ["graduated", "aged_out", "returned_to_family", "transferred", "deceased"];
    for (const l of [EXIT_COPY.ar, EXIT_COPY.en]) {
      expect(Object.keys(l.reasons)).toEqual([...codes, "other"]);
      expect(json(l)).not.toMatch(/[—–]/);
    }
    const page = read("src/components/sponsorship/SponsorshipChildPage.tsx");
    expect(page).toContain('!demo && s?.end_reason === "child_exit" && <ChildExitNote');
  });

  it("الإشعار يقول إنّ ملاحظة المراجع في مساحة الجهة، والصفحة تعرضها بكلّ أنواعها", () => {
    const sql = read("supabase/migrations/20261230120000_protection_and_notices.sql");
    expect(sql.match(/'السبب مكتوب في مساحة الجهة\.'/g)!.length).toBeGreaterThanOrEqual(3);
    // كلّ نوعٍ تُعيده القاعدة له جملةٌ في اللغتين، بلا شرطة، ولا نوع سواها.
    const kinds = ["report_returned", "edit_approved", "edit_rejected"];
    for (const k of kinds) expect(sql).toContain(k.startsWith("edit") ? `'orphan.${k}'` : `'${k}'`);
    for (const l of [FILE_NOTES_COPY.ar, FILE_NOTES_COPY.en]) {
      expect(Object.keys(l.notes)).toEqual(kinds);
      for (const f of Object.values(l.notes)) expect(f("2026-11")).toMatch(/^[^—–]+:$/);
      expect(l.notes.report_returned("2026-11")).toContain("2026-11");
    }
    const page = read("src/routes/_authenticated/org.tsx");
    expect(page).toContain("<ReviewNotes notes={o.review_notes} />");
    expect(page).toContain("reason={o.rejection_reason}");
    expect(page).toContain("data-suspension-reason");
    expect(read("src/components/org/OrgRegistration.tsx")).toContain("{k.decision_note}");
  });

  it("المدير يعرف أين تُقرأ ملاحظته، ولا يُقال له إنّها تُرسل", () => {
    const report = read("src/components/impact/ReportQueue.tsx");
    const inbox = read("src/components/admin/DecisionInbox.tsx");
    expect(report).toContain("ما الذي يُصحَّح؟ تقرؤه الجهة في مساحتها.");
    expect(inbox).toContain("ملاحظة تقرؤها الجهة في مساحتها (اختياري)");
    expect(`${report}${inbox}`).not.toMatch(/note_names_child|تُرسل في إشعار/);
  });
});
