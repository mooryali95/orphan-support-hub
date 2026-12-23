import { describe, expect, it } from "vitest";

import { countriesFor, pageCount, sponsorToday, TODAY_ACTION, todayRoleFor } from "./today";

const access = (roles: Array<"supervisor" | "data_entry" | "viewer">) => ({
  admin: false,
  countries: roles.map((role, i) => ({ code: ["LK", "PK", "SD"][i]!, name_ar: "", role })),
});

describe("todayRoleFor", () => {
  it("ranks admin, supervisor, data entry, then sponsor", () => {
    expect(todayRoleFor(["admin", "sponsor"], null)).toBe("admin");
    expect(todayRoleFor([], { admin: true, countries: [] })).toBe("admin");
    expect(todayRoleFor(["sponsor"], access(["data_entry", "supervisor"]))).toBe("supervisor");
    expect(todayRoleFor([], access(["data_entry"]))).toBe("data_entry");
    expect(todayRoleFor([], access(["viewer"]))).toBe("sponsor");
    expect(todayRoleFor(["sponsor"])).toBe("sponsor");
  });

  it("has no separate donor role and one action per role", () => {
    expect(Object.keys(TODAY_ACTION).sort()).toEqual(
      ["admin", "data_entry", "sponsor", "supervisor"].sort(),
    );
  });
});

describe("countriesFor", () => {
  it("keeps only the countries where the role holds", () => {
    const a = access(["data_entry", "supervisor", "viewer"]);
    expect(countriesFor(a, "supervisor")).toEqual(["PK"]);
    expect(countriesFor(a, "data_entry")).toEqual(["LK"]);
    expect(countriesFor(a, "sponsor")).toEqual([]);
    expect(countriesFor(null, "supervisor")).toEqual([]);
  });
});

describe("counts", () => {
  it("marks a full page as a lower bound", () => {
    expect(pageCount(100, 100)).toEqual({ n: 100, more: true });
    expect(pageCount(3, 100)).toEqual({ n: 3, more: false });
  });

  const row = (status: string, cancel: string | null = null) => ({
    status,
    cancel_effective_at: cancel,
    type: "monthly",
    amount: 40,
    currency: "USD",
  });

  it("counts a paused and an ending sponsorship as the sponsor's own", () => {
    // أوقفنا خصمها، أو سُجّل إنهاؤها وشهرها المدفوع جارٍ: كلتاهما كفالةٌ قائمة لا «ابدأ كفالتك»
    for (const one of [row("paused"), row("active", "2027-01-23"), row("paused", "2027-01-23")]) {
      const t = sponsorToday([one]);
      expect(t.running).toEqual([one]);
      expect(t.next).toBe("child");
      // ولا شهر قادمٌ يُخصم من أيٍّ منها
      expect(t.monthly.size).toBe(0);
    }
    expect(sponsorToday([row("active"), row("active", "2026-12-01")])).toMatchObject({
      pending: 0,
      next: "child",
      monthly: new Map([["USD", 40]]),
    });
  });

  it("offers a start only to someone who has none, and leaves a pending payment to its strip", () => {
    expect(sponsorToday([]).next).toBe("start");
    expect(sponsorToday([row("cancelled"), row("completed")]).next).toBe("start");
    expect(sponsorToday([row("pending_payment")])).toMatchObject({ pending: 1, next: null });
    expect(sponsorToday([row("active"), row("pending_payment")]).next).toBe("child");
  });
});
