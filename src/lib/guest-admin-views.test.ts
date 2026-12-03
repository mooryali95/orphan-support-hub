import { describe, expect, it } from "vitest";
import { deadlineState, normalizeReceiptQuery, refundSteps, stopState } from "./guest-admin-views";

describe("guest admin views helpers", () => {
  it("normalizes receipt queries and refuses wildcards", () => {
    expect(normalizeReceiptQuery(" g-202612-ab12 ")).toBe("G-202612-AB12");
    expect(normalizeReceiptQuery("202612")).toBe("G-202612");
    expect(normalizeReceiptQuery("G-%")).toBeNull();
    expect(normalizeReceiptQuery("G-_x")).toBeNull();
    expect(normalizeReceiptQuery("")).toBeNull();
  });

  it("reads deadlines", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    expect(deadlineState(null, now)).toBe("none");
    expect(deadlineState("2026-12-09T00:00:00Z", now)).toBe("passed");
    expect(deadlineState("2026-12-12T00:00:00Z", now)).toBe("soon");
    expect(deadlineState("2026-12-30T00:00:00Z", now)).toBe("ok");
  });

  it("reads the subscription stop state", () => {
    expect(stopState({ sub_stop_state: null, sub_stop_attempts: 0 })).toBe("none");
    expect(stopState({ sub_stop_state: "pending", sub_stop_attempts: 1 })).toBe("pending");
    expect(stopState({ sub_stop_state: "pending", sub_stop_attempts: 3 })).toBe("failing");
    expect(stopState({ sub_stop_state: "done", sub_stop_attempts: 3 })).toBe("done");
  });

  it("turns cumulative refunds into steps", () => {
    const s = refundSteps([
      { at: "a", refunded_total: 30, full: false, backfilled: false },
      { at: "b", refunded_total: 100, full: true, backfilled: false },
    ]);
    expect(s.map((e) => e.step)).toEqual([30, 70]);
  });
});
