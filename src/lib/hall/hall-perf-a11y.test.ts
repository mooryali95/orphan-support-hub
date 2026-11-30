import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { INTENT_EVENTS, onFirstIntent } from "@/lib/hall/intent";

const read = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");

describe("hall: the scene waits for intent", () => {
  it("runs once on the first intent event and then stops listening", () => {
    const target = new EventTarget();
    const run = vi.fn();
    onFirstIntent(target, run);
    expect(run).not.toHaveBeenCalled();
    target.dispatchEvent(new Event("pointermove"));
    target.dispatchEvent(new Event("keydown"));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("never runs after it is stopped", () => {
    const target = new EventTarget();
    const run = vi.fn();
    onFirstIntent(target, run)();
    for (const e of INTENT_EVENTS) target.dispatchEvent(new Event(e));
    expect(run).not.toHaveBeenCalled();
  });

  it("a hard load does not warm the scene; only a link's preload does", () => {
    const route = read("src/routes/hall.tsx");
    expect(route).not.toMatch(/window\.location\.pathname === "\/hall"/);
    expect(route).toMatch(/if \(preload\) warmHall\(search\)/);
  });

  it("the hall page budget is 600KB and the vision budget stays 388KB", () => {
    const e2e = read("scripts/e2e-vision.mjs");
    expect(e2e).toMatch(/HALL_BUDGET_KB \?\? 600\)/);
    expect(e2e).toMatch(/VISION_BUDGET_KB \?\? 388\)/);
  });
});

describe("hall: landmarks and ownership", () => {
  const page = read("src/routes/hall.lazy.tsx");

  it("wraps the gate in main with a skip link to it", () => {
    expect(page).toMatch(/<main id="main" tabIndex=\{-1\}/);
    expect(page).toMatch(/<a href="#main" className="hall-skip">/);
  });

  it("shows one owner plate and the owner's line as OwnerLine text", () => {
    expect(page.match(/<WamyLogo \/>/g)).toHaveLength(1);
    expect(page).toMatch(/<OwnerLine onDark \/>/);
    expect(page).not.toMatch(/gate-owner-plate/);
  });
});

describe("hall: transform-only entrance", () => {
  const css = read("src/components/hall/hall.css");
  const rise = css.slice(css.indexOf("@keyframes g-rise"));
  const body = rise.slice(0, rise.indexOf("\n}\n"));

  it("moves the gate's words without fading or blurring them", () => {
    expect(body).toMatch(/transform/);
    expect(body).not.toMatch(/opacity|filter|blur/);
  });

  it("hides the gate's hero mark on phones, beside the header's mark", () => {
    expect(css).toMatch(/max-width: 639px\)\s*\{\s*\.hall #gate \.mark \{\s*display: none;/);
  });
});

describe("ask: the assistant is its own chunk", () => {
  it("AskView loads SupporterAssistant lazily", () => {
    const view = read("src/components/ask/AskView.tsx");
    expect(view).not.toMatch(/^import \{ SupporterAssistant \}/m);
    expect(view).toMatch(/lazy\(\(\) =>\s*import\("@\/components\/SupporterAssistant"\)/);
  });
});
