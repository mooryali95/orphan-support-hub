import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { useHydrated, useNow } from "@/hooks/useHydrated";

function Probe() {
  const hydrated = useHydrated();
  const now = useNow();
  return createElement("p", null, `${hydrated}|${now === null ? "none" : "time"}`);
}

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("hydration-safe reads (418/419)", () => {
  it("renders no clock and no browser state on the server, so hydration sees the same markup", () => {
    expect(renderToString(createElement(Probe))).toBe("<p>false|none</p>");
  });

  it("keeps Date.now out of the render of the trust tiles and the trial impact page", () => {
    expect(src("components/admin/today/TodayTiles.tsx")).not.toMatch(/=\s*Date\.now\(\)/);
    expect(src("components/admin/today/TodayTiles.tsx")).toMatch(/useNow\(\)/);
    // تُحذف صفحة التجربة مع وضع التجربة، فلا يُفحص إلا ما بقي.
    if (existsSync(new URL("../routes/try.impact.tsx", import.meta.url)))
      expect(src("routes/try.impact.tsx")).not.toMatch(/new Date\(Date\.now\(\)/);
  });

  it("lets only the footer year differ between server and browser", () => {
    expect(src("components/SiteFooter.tsx")).toMatch(
      /<span suppressHydrationWarning>\{new Date\(\)\.getFullYear\(\)\}<\/span>/,
    );
  });
});
