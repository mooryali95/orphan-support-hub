import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { CountryAccess } from "@/lib/golden-record";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
  useRouterState: () => false,
  useNavigate: () => () => {},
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

const { TodayTiles } = await import("./TodayTiles");
const { TodayQueue } = await import("./TodayQueue");
const { TODAY_COPY } = await import("./copy");
const { NO_FILTERS } = await import("./queue");
const t = TODAY_COPY.ar as typeof TODAY_COPY.ar;

const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const render = (el: ReactNode, inbox?: unknown) => {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  if (inbox !== undefined) {
    qc.setQueryData(["decision-inbox"], inbox);
    for (const k of ["golden-alerts", "golden-conflicts", "golden-links", "child-updates-queue"])
      qc.setQueryData([k, null], { ok: true, data: [] });
  }
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, el));
};
const access = { admin: true, countries: [] } as unknown as CountryAccess;
const queue = (inbox?: unknown) =>
  text(
    render(
      createElement(TodayQueue, {
        access,
        scope: "admin",
        filters: NO_FILTERS,
        setFilters: () => {},
        onOpenCountry: () => {},
      }),
      inbox,
    ),
  );

describe("طابورٌ لم يُقرأ لا يُقال عنه إنه خالٍ", () => {
  const tile = (unread: "pending" | "failed" | null) => {
    const html = render(
      createElement(TodayTiles, { items: [], unread, onFilter: () => {}, onOpenTrust: () => {} }),
    );
    return html.split("<li").find((x) => x.includes(t.tiles.transfers))!;
  };

  it("مربّع التحويلات صفرٌ حين قُرئ، وشرطةٌ حين تعذّر، وانتظارٌ قبل أن يصل", () => {
    expect(text(`<li${tile(null)}`)).toMatch(/ 0 /);
    expect(text(`<li${tile("failed")}`)).toContain("—");
    expect(text(`<li${tile("failed")}`)).not.toMatch(/ 0 /);
    expect(text(`<li${tile("pending")}`)).not.toMatch(/ 0 |—/);
  });

  it("العنوان لا يقول «لا بنود» والقراءة تعذّرت، ويقولها حين قُرئ فلم يوجد", () => {
    const failed = queue({ ok: false });
    expect(failed).toContain(t.failed);
    expect(failed).not.toContain(t.items(0));
    expect(failed).not.toContain(t.shown.replace("{0}", "0").replace("{1}", "0"));
    expect(queue([])).toContain(t.items(0));
    expect(queue()).not.toContain(t.items(0));
  });
});
