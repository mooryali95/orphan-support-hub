import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** h-5 w-9 (20×36) plus -inset-y-3 / -inset-x-1 on ::after: a 44×44 hit area, visual size unchanged. */
describe("Switch touch target", () => {
  const src = readFileSync("src/components/ui/switch.tsx", "utf8");
  it("keeps the 20×36 track and extends the hit area to 44px on every pointer", () => {
    expect(src).toContain("h-5 w-9");
    expect(src).toContain("relative");
    expect(src).toContain("after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']");
    expect(src).not.toContain("pointer-coarse:after");
  });
});
