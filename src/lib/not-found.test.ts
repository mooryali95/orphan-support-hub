import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isRootOnlyMatch, NOT_FOUND_ACTIONS, pageTitle } from "@/lib/not-found";

const root = readFileSync(new URL("../components/NotFoundBody.tsx", import.meta.url), "utf8");
const shell = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");

describe("404 page", () => {
  it("titles the page with the 404 heading and the brand", () => {
    expect(pageTitle("This page does not exist", "Kahatayn")).toBe(
      "This page does not exist · Kahatayn",
    );
  });
  it("treats a root-only match as not found", () => {
    expect(isRootOnlyMatch([{}])).toBe(true);
    expect(isRootOnlyMatch([{}, {}])).toBe(false);
  });
  it("stacks the actions full width below sm", () => {
    const cls = NOT_FOUND_ACTIONS.split(" ");
    expect(cls).toContain("flex-col");
    expect(cls).toContain("items-stretch");
    expect(cls).toContain("sm:flex-row");
    expect(cls).not.toContain("flex-wrap");
  });
  it("keeps 44px buttons and links home, the hall and the gated trial", () => {
    expect(root).toMatch(/const ACTION =\s*"[^"]*\bh-11\b/);
    expect(root).toContain('<Link to="/hall"');
    expect(root).toContain('trialRoute("/try")');
    expect(root).toMatch(/TRIAL_ENABLED \? \(\s*<Link to=\{trialRoute\("\/try"\)\}/);
    expect(root).not.toMatch(/from "@\/lib\/try-|from "@\/routes\/try/);
    // only the 404 body is a lazy chunk; header, footer and title stay in the shell
    expect(shell).toContain('lazy(() => import("@/components/NotFoundBody"))');
  });
});
