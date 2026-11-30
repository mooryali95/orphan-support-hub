import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEMO_CODE_RE, displayCode, isDemoCode } from "@/lib/demo-label";
import { DemoCode } from "@/components/DemoCode";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("sample codes stay internal", () => {
  it("shows a human label instead of a DEMO- code", () => {
    expect(displayCode("DEMO-TD-01", "ar")).toBe("ملف نموذجي");
    expect(displayCode("DEMO-TRY-01", "en")).toBe("Sample file");
    expect(displayCode("LK-0042", "ar")).toBe("LK-0042");
    expect(isDemoCode("DEMO-X")).toBe(true);
    expect(isDemoCode(undefined)).toBe(false);
  });

  it("never renders a raw DEMO- code for sample codes", () => {
    for (const code of ["DEMO-TD-01", "DEMO-TRY-01", "DEMO-STORY-01", "DEMO-AL-0007"]) {
      const html = renderToStaticMarkup(createElement(DemoCode, { code }));
      expect(html).not.toMatch(DEMO_CODE_RE);
    }
  });

  it("screens that show a file code pass it through the display helper", () => {
    const files = [
      "src/routes/try.$childId.tsx",
      "src/routes/try.pay.tsx",
      "src/routes/try.office.lazy.tsx",
      "src/components/try/story/TryStory.tsx",
      "src/components/guardian/GuardianChildCard.tsx",
      "src/components/guardian/GuardianBoard.tsx",
      "src/components/sponsorship/TransferInstructions.tsx",
      "src/components/admin/review/ReviewQueue.tsx",
      "src/components/admin/data/sources/shared.tsx",
    ];
    for (const f of files.filter((p) => existsSync(join(process.cwd(), p)))) {
      const src = read(f);
      expect(src, f).toMatch(/displayCode\(|<DemoCode /);
      expect(src, f).not.toMatch(/>\s*\{(child|o|c|x|open)\.code\}\s*</);
    }
  });
});
