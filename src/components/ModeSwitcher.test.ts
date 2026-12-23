import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ViewMode } from "@/lib/view-mode";

const now = vi.hoisted(() => ({ mode: "supporter", modes: ["supporter"], known: true }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => () => {} }));
vi.mock("@/hooks/useViewMode", () => ({
  useViewMode: () => ({ ...now, setMode: () => {}, workspaces: null, signedIn: true }),
}));

const { ModeSwitcher } = await import("@/components/ModeSwitcher");
const chip = (mode: ViewMode, modes: ViewMode[], known: boolean) => {
  Object.assign(now, { mode, modes, known });
  return renderToStaticMarkup(createElement(ModeSwitcher)).replace(/<[^>]+>/g, "");
};

describe("شارة الدور في رأس لوحته", () => {
  it("عضو فريق الدولة يُسمّى بدوره، والداعم داعم", () => {
    expect(chip("country", ["country", "supporter"], true)).toContain("فريق الدولة");
    expect(chip("supporter", ["supporter"], true)).toBe("داعم");
  });

  it("من لم تُقرأ أدواره لا يُقال عنه «داعم»", () => {
    expect(chip("supporter", ["supporter"], false)).toBe("");
  });
});
