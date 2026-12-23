import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { keepReaderInPlace } from "@/lib/arrival-scroll";

const page = (hash = "") => ({ location: { hash } });
const heard = vi.fn();
function arrive(type: string, scrollY = 0) {
  vi.stubGlobal("window", { scrollY });
  vi.stubGlobal("document", { dispatchEvent: (e: Event) => heard(e.type) });
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([
    { type } as unknown as PerformanceEntry,
  ]);
  return keepReaderInPlace();
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  heard.mockClear();
});

describe("a reader who scrolled before the page came alive", () => {
  it("stays where she is on a fresh visit, and later pages open at their top", () => {
    const moves = arrive("navigate");
    expect(moves(page())).toBe(false);
    expect(moves(page())).toBe(true);
  });

  it("the router hears of a scroll that came before it, so the way back finds her place", () => {
    arrive("navigate", 500)(page());
    expect(heard.mock.calls).toEqual([["scroll"]]);
    heard.mockClear();
    arrive("navigate")(page());
    arrive("reload", 500)(page());
    expect(heard).not.toHaveBeenCalled();
  });

  it("a reload, a way back and a link to a section still go to their place", () => {
    expect(arrive("reload")(page())).toBe(true);
    expect(arrive("back_forward")(page())).toBe(true);
    expect(arrive("navigate")(page("journey"))).toBe(true);
  });

  it("the server always writes the script that restores a saved place", () => {
    expect(keepReaderInPlace()(page())).toBe(true);
  });

  it("is what the router uses", () => {
    expect(readFileSync("src/router.tsx", "utf8")).toContain(
      "scrollRestoration: keepReaderInPlace(),",
    );
  });
});
