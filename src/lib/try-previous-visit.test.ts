import { describe, expect, it } from "vitest";

import type { EvidenceMonth } from "@/lib/impact-evidence";
import { previousVisitSeed } from "@/lib/try-previous-visit";

const row = (id: string, month: string, reached: number, extra: Partial<EvidenceMonth> = {}) =>
  ({
    id,
    month,
    child: "مريم",
    amount: 50,
    currency: "EUR",
    reached,
    upcoming: false,
    issue: false,
    deliveredAt: null,
    paidAt: null,
    receipt: null,
    sponsorshipId: "s1",
    ...extra,
  }) as EvidenceMonth;

describe("بذرة الزيارة السابقة", () => {
  it("تعيد أحدث ثلاثة قيود خطوةً واحدة وتترك الباقي كما هو", () => {
    const rows = [
      row("a", "2026-08", 3),
      row("b", "2026-09", 3),
      row("c", "2026-10", 3),
      row("d", "2026-11", 2),
    ];
    expect(previousVisitSeed(rows)).toEqual({ a: 3, b: 2, c: 2, d: 1 });
  });

  it("لا تمسّ قيدًا فيه مشكلة ولا شهرًا قادمًا ولا قيدًا لم يتجاوز الدفع", () => {
    const rows = [
      row("x", "2026-11", 1, { issue: true }),
      row("y", "2026-12", 0, { upcoming: true }),
      row("z", "2026-10", 1),
    ];
    expect(previousVisitSeed(rows)).toEqual({ x: 0, y: 0, z: 1 });
  });

  it("عدد صفر يعيد حال اليوم فلا جديد", () => {
    expect(previousVisitSeed([row("a", "2026-10", 3)], 0)).toEqual({ a: 3 });
  });
});
