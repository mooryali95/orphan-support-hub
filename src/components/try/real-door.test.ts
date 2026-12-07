import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { REAL_DOOR_TO, realDoorOf } from "./real-door";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ملفّ تجربة: يُحذف مع التجربة (trial.manifest.json يشمل src/components/try/**).
describe("trial real door is guest first", () => {
  it("the trial's real door keeps its confirmation and follows the real directory", () => {
    const src = read("./TryHeader.tsx");
    expect(src).toContain("data-try-real-confirm");
    expect(src).toContain("<Link to={REAL_DOOR_TO[door]} onClick={exitDemo}");
    // no promise that the demo choice is kept, and no sign in from the door
    expect(src).not.toContain("سجّل الآن لحفظ ما اخترته");
    expect(src).not.toContain("data-try-real-sign-in");
    expect(src).not.toContain("register()");
  });

  it("an empty real directory sends the visitor to support a place, honestly", () => {
    expect(realDoorOf({ rows: [], total: 0, error: null } as never)).toBe("launching");
    expect(REAL_DOOR_TO.launching).toBe("/support");
    expect(realDoorOf({ total: 3, error: null })).toBe("children");
    expect(REAL_DOOR_TO.children).toBe("/orphans");
    // a failed or pending read promises nothing either way
    expect(realDoorOf(undefined)).toBe("unknown");
    expect(realDoorOf({ total: 0, error: "boom" })).toBe("unknown");
    const src = read("./TryHeader.tsx");
    expect(src).toContain("المنصّة الحقيقية قيد الإطلاق");
  });

  it("leaving the trial invites browsing, not a sign in", () => {
    const src = read("./TryShell.tsx");
    expect(src).not.toContain('to: "/auth"');
    expect(src).toContain('router.navigate({ to: "/orphans" })');
    expect(src).not.toMatch(/dialogHint:[^\n]*\n[^\n]*(جوجل|Google)/);
  });
});
