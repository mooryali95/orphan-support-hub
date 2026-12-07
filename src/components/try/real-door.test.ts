import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

// ملفّ تجربة: يُحذف مع التجربة (trial.manifest.json يشمل src/components/try/**).
describe("trial real door is guest first", () => {
  it("the trial's real door keeps its confirmation and opens the real children list", () => {
    const src = read("./TryHeader.tsx");
    expect(src).toContain("data-try-real-confirm");
    const go = src.slice(src.indexOf("data-try-real-go"), src.indexOf("data-try-real-sign-in"));
    expect(go).toContain('<Link to="/orphans" onClick={exitDemo}>');
    expect(go).not.toContain("register()");
    // signing in stays an explicit, secondary choice
    expect(src).toMatch(/data-try-real-sign-in[\s\S]*register\(\)/);
  });

  it("leaving the trial invites browsing, not a sign in", () => {
    const src = read("./TryShell.tsx");
    expect(src).not.toContain('to: "/auth"');
    expect(src).toContain('router.navigate({ to: "/orphans" })');
    // the hint never promises a sign in method the sheet may not show
    expect(src).not.toMatch(/dialogHint:[^\n]*\n[^\n]*(جوجل|Google)/);
  });
});
