import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GROUP_COLLAPSED, hiddenGroupOf } from "./queue";

describe("today queue groups collapse to five rows", () => {
  const sizes = { overdue: 8, today: 3, waiting: 20 };
  it("collapses at five", () => expect(GROUP_COLLAPSED).toBe(5));
  it("rows past the fifth of a collapsed group are hidden", () => {
    expect(hiddenGroupOf(4, sizes, {})).toBeNull();
    expect(hiddenGroupOf(5, sizes, {})).toBe("overdue");
    expect(hiddenGroupOf(9, sizes, {})).toBeNull(); // today, second row
    expect(hiddenGroupOf(11 + 5, sizes, {})).toBe("waiting");
  });
  it("an expanded group hides nothing", () => {
    expect(hiddenGroupOf(5, sizes, { overdue: true })).toBeNull();
  });
  it("the toggle is a button with aria-expanded and the Arabic label", () => {
    const src = readFileSync(join(__dirname, "TodayQueue.tsx"), "utf8");
    expect(src).toContain("aria-expanded={!!expanded[g]}");
    expect(readFileSync(join(__dirname, "copy.ts"), "utf8")).toContain('showMore: "عرض المزيد"');
  });
});
