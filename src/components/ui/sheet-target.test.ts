import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** a 16px cross plus 14px on each side of ::after: a 44×44 press, the look unchanged. */
describe("Sheet close button touch target", () => {
  const close = readFileSync("src/components/ui/sheet.tsx", "utf8")
    .split("<SheetPrimitive.Close className=")[1]!
    .split("</SheetPrimitive.Close>")[0]!;
  it("keeps the 16px cross where it is and extends its hit area to 44px", () => {
    expect(close).toContain('<X className="h-4 w-4" />');
    expect(close).toContain("absolute right-4 top-4");
    expect(close).toContain("after:absolute after:-inset-3.5 after:content-['']");
    // nothing that changes how it looks
    expect(close).not.toMatch(/\b(p|px|py|size|min-h|min-w)-\d/);
  });
});
