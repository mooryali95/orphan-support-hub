import { describe, expect, it } from "vitest";

import { bottomSheetClasses } from "@/components/ui/bottom-sheet";

import { sponsorFileLead } from "./sponsor-file";

const base = { type: "monthly", status: "active", nextChargeAt: "2026-12-05" };

describe("sponsorFileLead", () => {
  it("يبدأ بآخر لحظةٍ معتمدة منشورة", () => {
    const r = sponsorFileLead({
      ...base,
      reports: [
        { id: "a", period: "2026-09", published_at: "2026-10-01", status: "approved" },
        { id: "b", period: "2026-10", published_at: "2026-11-01", status: "approved" },
        { id: "c", period: "2026-11", published_at: "2026-11-20", status: "pending" },
        { id: "d", period: "2026-11", published_at: null, status: "approved" },
      ],
    });
    expect(r.moment?.id).toBe("b");
  });

  it("لا لحظة بلا تقريرٍ معتمد", () => {
    expect(sponsorFileLead({ ...base, reports: [] }).moment).toBeNull();
  });

  it("الدفعة القادمة لكفالةٍ شهرية جارية فقط", () => {
    expect(sponsorFileLead({ ...base, reports: [] }).next).toBe("2026-12-05");
    expect(sponsorFileLead({ ...base, status: "paused", reports: [] }).next).toBeNull();
    expect(sponsorFileLead({ ...base, type: "one_time", reports: [] }).next).toBeNull();
    expect(
      sponsorFileLead({ ...base, cancelEffectiveAt: "2026-12-31", reports: [] }).next,
    ).toBeNull();
  });

  it("سنة السجلّ هي السنة الجارية", () => {
    const now = new Date("2026-11-30T00:00:00Z");
    expect(sponsorFileLead({ ...base, reports: [], now }).statementYear).toBe(2026);
  });
});

describe("BottomSheet keepTarget", () => {
  it("على الهاتف لا تعتيم وتبقى الورقة دون ثلثي الشاشة", () => {
    const k = bottomSheetClasses(true);
    expect(k.overlay).toContain("bg-transparent");
    expect(k.content).toContain("max-h-[60dvh]");
    expect(k.content).toContain("bottom-0");
  });
  it("بلا keepTarget تعتيمٌ عادي، وحوارٌ في الوسط على الشاشة الأعرض", () => {
    const k = bottomSheetClasses(false);
    expect(k.overlay).not.toContain("bg-transparent");
    expect(k.content).toContain("sm:top-[50%]");
  });
});
