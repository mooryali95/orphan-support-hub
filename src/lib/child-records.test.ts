import { describe, expect, it } from "vitest";
import { fieldLocks, needsLock } from "./child-records";
import type { ChildFileField } from "./golden-record";

const base: ChildFileField = {
  field: "city",
  field_group: "current",
  risk: "low",
  owner: "office",
  value: "x",
  from_role: "office",
  applied_at: null,
  pinned: false,
  wamy: null,
  office: null,
  open_conflict: false,
} as unknown as ChildFileField;

describe("child-records locks", () => {
  it("free low-risk office field has no lock", () => {
    expect(fieldLocks(base, 0)).toEqual([]);
  });
  it("critical field names a second person", () => {
    const l = fieldLocks({ ...base, risk: "critical" }, 0);
    expect(l[0]?.approver).toContain("شخصٌ ثانٍ");
  });
  it("identity with active sponsorship and wamy owner both lock", () => {
    const l = fieldLocks({ ...base, field_group: "identity", owner: "wamy" }, 1);
    expect(l).toHaveLength(2);
  });
  it("needs lock follows drizzle 0010 statuses", () => {
    expect(needsLock("draft")).toBeNull();
    expect(needsLock("approved")).not.toBeNull();
  });
});
