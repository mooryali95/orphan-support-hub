import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { KILL_COPY } from "@/components/admin/data/sources/KillSwitches";
import { SOURCES_COPY } from "@/components/admin/data/sources-copy";
import { SOURCES_ERRORS_COPY } from "@/components/admin/data/sources-errors.copy";
import { EXIT_COPY } from "@/components/sponsorship/ChildExitNote";
import { FREEZE_CODES } from "@/lib/kill-switch.functions";
import { decisionErrorText, NOTE_NAMES_CHILD } from "@/lib/note-names-child";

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

  it("ملاحظةٌ تسمّي الطفل تُردّ بجملةٍ تقول ما يُصلَح، في الشاشتين", () => {
    expect(decisionErrorText("note_names_child", "x")).toBe(NOTE_NAMES_CHILD);
    expect(decisionErrorText("failed", "x")).toBe("x");
    for (const p of [
      "src/components/admin/DecisionInbox.tsx",
      "src/components/impact/ReportQueue.tsx",
    ])
      expect(read(p)).toContain("decisionErrorText(");
  });
});
