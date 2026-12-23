import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { CountryAccess } from "@/lib/golden-record";

const went: Record<string, unknown>[] = [];
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
  useRouterState: () => false,
  useNavigate: () => (to: Record<string, unknown>) => void went.push(to),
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
const { useUrlFilters } = await import("./useUrlFilters");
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
const page = (inbox?: unknown, props?: { aboveWaiting?: boolean; onOpenTrust?: () => void }) =>
  render(
    createElement(TodayQueue, {
      access,
      scope: "admin",
      filters: NO_FILTERS,
      setFilters: () => {},
      onOpenCountry: () => {},
      ...props,
    }),
    inbox,
  );
const queue = (inbox?: unknown) => text(page(inbox));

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

describe("الصفوف لا تنزل من تحت الإصبع", () => {
  const one = [
    { kind: "money_issue", id: "i1", title: "مريم", subtitle: "188", created_at: "2026-12-01" },
  ];
  const rows = (html: string) => html.split("data-row=").length - 1;

  it("ما فوقها لم يُعرف بعد: تُمسك، ولا يُقال إنها خلت", () => {
    expect(rows(page(one))).toBe(1);
    const held = page(one, { aboveWaiting: true });
    expect(rows(held)).toBe(0);
    expect(text(held)).toContain(t.loading);
    expect(text(page([], { aboveWaiting: true }))).not.toContain(t.empty);
  });

  it("الملخّص يُرسم معها من أوّل رسم، لا يصل بعدها", () => {
    expect(page(one, { onOpenTrust: () => {} })).toContain(`aria-label="${t.tiles.label}"`);
  });

  it("المرشّح يُكتب في العنوان ولا يردّ الصفحة إلى أعلاها", () => {
    went.length = 0;
    let set: ((p: { q: string }) => void) | undefined;
    const Probe = () => {
      set = useUrlFilters()[1];
      return null;
    };
    renderToStaticMarkup(createElement(Probe));
    set!({ q: "مريم" });
    expect(went).toHaveLength(1);
    expect(went[0]).toMatchObject({ replace: true, resetScroll: false });
  });
});
