import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

import type { AccessRequestRow } from "@/integrations/supabase/types.extra";

type Press = {
  text: string;
  className: string | undefined;
  onClick: (() => unknown) | undefined;
};
const pressed: Press[] = [];
const answer = { ok: true };

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<typeof import("@tanstack/react-start")>()),
  useServerFn: () => async () => answer,
}));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {} } }));
vi.mock("@/components/ui/button", () => ({
  Button: (p: { children?: ReactNode; className?: string; onClick?: () => unknown }) => {
    const text = [p.children].flat(3).filter((x) => typeof x === "string");
    pressed.push({ text: text.join("").trim(), className: p.className, onClick: p.onClick });
    return createElement("button", null, p.children);
  },
}));

const { AccessDecision } = await import("./AccessDecision");

const row = { id: "r1", package_scopes: ["name"], granted_scopes: null } as never;
const render = (onDecided: () => void) => {
  const qc = new QueryClient();
  const touched = vi.spyOn(qc, "invalidateQueries");
  const html = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: qc },
      createElement(AccessDecision, {
        row: row as AccessRequestRow,
        mode: "pending",
        days: 180,
        onDecided,
      }),
    ),
  );
  return { html, touched };
};

beforeEach(() => {
  pressed.length = 0;
  answer.ok = true;
});

it.each(["إذن بالمختار", "رفض"])("«%s» في لوح القرار يغلقه ويحدّث قائمته", async (name) => {
  const done = vi.fn();
  const { touched } = render(done);
  await pressed.find((b) => b.text === name)!.onClick!();
  await vi.waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  expect(touched).toHaveBeenCalledWith({ queryKey: ["decision-inbox"] });
});

it("ما لم يُحفظ لا يُغلق اللوح", async () => {
  const done = vi.fn();
  answer.ok = false;
  render(done);
  await pressed.find((b) => b.text === "رفض")!.onClick!();
  await new Promise((r) => setTimeout(r));
  expect(done).not.toHaveBeenCalled();
});

it("أزرارُه تُلمس بالإصبع: 44 بكسل فأكثر", () => {
  render(() => {});
  expect(pressed.length).toBeGreaterThanOrEqual(3);
  for (const b of pressed) expect(b.className, b.text).toMatch(/\b(min-h|size)-11\b/);
});
