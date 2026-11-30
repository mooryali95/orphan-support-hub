import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  canSettle,
  compareRows,
  decisionBlock,
  deferred,
  reasonValid,
  REVIEW_UNDO_MS,
  type ReviewItem,
} from "@/lib/review-queue";

const item = (over: Partial<ReviewItem> = {}): ReviewItem =>
  ({
    id: "c1",
    orphan_id: "o1",
    code: "DEMO-1",
    name: "DEMO",
    country: "LK",
    field: "birth_date",
    field_group: "identity",
    kind: "critical_change",
    risk: "critical",
    current: "2005-04-12",
    proposed: "2006-04-12",
    wamy: null,
    office: "2005-04-12",
    created_at: "2026-11-30T00:00:00Z",
    ...over,
  }) as ReviewItem;

describe("طابور المراجعة", () => {
  it("لا يحسم الرافع بنده، ولا استثناء", () => {
    expect(canSettle(item({ mine: true }))).toBe(false);
    expect(canSettle(item({ mine: true, risk: "low", kind: "disagreement" }))).toBe(false);
    expect(decisionBlock(item({ mine: true }), { id: "c1", action: "approve" })).toBe(
      "four_eyes_required",
    );
    expect(decisionBlock(item(), { id: "c1", action: "approve" })).toBeNull();
  });

  it("الرفض يحتاج سبباً مكتوباً", () => {
    expect(reasonValid("")).toBe(false);
    expect(reasonValid("   لا ")).toBe(false);
    expect(reasonValid("الوثيقة لا تطابق")).toBe(true);
    expect(reasonValid("x".repeat(501))).toBe(false);
    expect(decisionBlock(item(), { id: "c1", action: "reject" })).toBe("reason_required");
    expect(
      decisionBlock(item(), { id: "c1", action: "reject", reason: "تاريخ مخالف للوثيقة" }),
    ).toBeNull();
  });

  it("المقارنة القديمة مقابل الجديدة، بلا القيم الفارغة", () => {
    const rows = compareRows(item());
    expect(rows.map((r) => r.key)).toEqual(["proposed", "office"]);
    expect(rows[0]).toMatchObject({ before: "2005-04-12", after: "2006-04-12", changed: true });
    expect(rows[1]!.changed).toBe(false);
  });

  it("التراجع يلغي قبل الإرسال، والمهلة تنفّذ مرةً واحدة", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const a = deferred(run);
    expect(a.cancel()).toBe(true);
    vi.advanceTimersByTime(REVIEW_UNDO_MS + 1);
    expect(run).not.toHaveBeenCalled();
    const b = deferred(run);
    vi.advanceTimersByTime(REVIEW_UNDO_MS);
    expect(run).toHaveBeenCalledTimes(1);
    expect(b.cancel()).toBe(false);
    b.flush();
    expect(run).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("الطابور يمرّ بمنفذ البيانات ولا يستورد ملفات التجربة", () => {
    const src = readFileSync(join(__dirname, "../components/admin/review/ReviewQueue.tsx"), "utf8");
    expect(src).not.toMatch(/try-/);
    expect(src).toMatch(/useDataFn\("golden.rejectConflict"/);
    expect(src).toMatch(/canSettle/);
  });
});
