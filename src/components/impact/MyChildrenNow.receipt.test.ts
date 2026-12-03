import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { codeFont, displayCode } from "@/lib/demo-label";

const src = readFileSync(new URL("./MyChildrenNow.tsx", import.meta.url), "utf8");

describe("MyChildrenNow receipt line", () => {
  it("shows a sample receipt as one reading label, never «إيصال إيصال نموذجي»", () => {
    const shown = `${displayCode("DEMO-R1", "ar", "receipt")}`;
    expect(shown.match(/إيصال/g)).toHaveLength(1);
    expect(codeFont("DEMO-R1")).toBe("font-sans");
    // the word «إيصال» is only written before a real code, isolated in bdi
    expect(src).not.toMatch(/\{c\.receipt\}\s*\{displayCode/);
    expect(src).toMatch(/<bdi dir="ltr" className="font-mono[^"]*">\s*\{r\.receipt\}/);
    expect(src).not.toMatch(/truncate tabular-nums text-caption/);
  });

  it("drops the «since your last visit» half panel for inline «جديد» marks", () => {
    expect(src).not.toContain("sinceTitle");
    expect(src).toContain("data-fresh");
  });

  it("builds the month steps as an ordered list with a current step and semantic months", () => {
    expect(src).not.toContain('role="img"');
    expect(src).toContain('aria-current={k === reached - 1 ? "step" : undefined}');
    expect(src).toContain("<time dateTime={r.month}");
  });
});
