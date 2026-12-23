import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, className }: { children: ReactNode; className?: string }) =>
    createElement("a", { className }, children),
  useRouterState: () => "/sponsorship/1",
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain["middleware"] = () => chain;
    chain["validator"] = () => chain;
    chain["inputValidator"] = () => chain;
    chain["handler"] = () => async () => null;
    return chain;
  },
  createIsomorphicFn: () => ({
    client: () => ({ server: () => () => "ar" }),
    server: () => ({ client: () => () => "ar" }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { PendingPaymentBar } = await import("./PendingPaymentBar");

it("زرّا التذكير بإتمام الدفع يُلمسان بالإصبع: 44 بكسل فأكثر", () => {
  const qc = new QueryClient();
  qc.setQueryData(["my-sponsorships"], {
    sponsorships: [{ status: "pending_payment", orphan: { display_name: "ليلى" } }],
  });
  const html = renderToStaticMarkup(
    createElement(QueryClientProvider, { client: qc }, createElement(PendingPaymentBar)),
  );
  expect(html).toContain("ليلى");
  expect(html.match(/<a[^>]*>/)![0]).toMatch(/\bmin-h-11\b/);
  expect(html.match(/<button[^>]*>/)![0]).toMatch(/\bsize-11\b/);
});
