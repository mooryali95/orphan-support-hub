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

  it("puts a pending payment before the child, and start when empty", () => {
    const row = (status: string, cancel: string | null = null) => ({
      status,
      cancel_effective_at: cancel,
    });
    expect(sponsorToday([row("active"), row("pending_payment")]).next).toBe("pay");
    expect(sponsorToday([row("active"), row("active", "2026-12-01")])).toEqual({
      active: 1,
      pending: 0,
      next: "child",
    });
    expect(sponsorToday([]).next).toBe("start");
  });
});
