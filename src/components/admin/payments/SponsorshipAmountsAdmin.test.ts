import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { AmountRow } from "@/lib/sponsorship-amounts";

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain["middleware"] = () => chain;
    chain["validator"] = () => chain;
    chain["handler"] = () => async () => null;
    return chain;
  },
  createIsomorphicFn: () => ({
    client: () => ({ server: () => () => "ar" }),
    server: () => ({ client: () => () => "ar" }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { COPY, Version } = await import("./SponsorshipAmountsAdmin");

const base: AmountRow = {
  id: "00000000-0000-4000-8000-000000000001",
  scope: "LK",
  currency: "USD",
  amount: 40,
  effective_from: "2026-12-07",
  status: "submitted",
  version: 2,
  note: null,
  created_by: "a***@example.org",
  created_at: "2026-12-06T10:00:00Z",
  submitted_by: "b***@example.org",
  submitted_at: "2026-12-06T11:00:00Z",
  approved_by: null,
  published_at: null,
  retired_by: null,
  retired_at: null,
  editors: 1,
  mine: false,
  can_publish: true,
};

const render = (row: AmountRow) =>
  renderToStaticMarkup(
    createElement(Version, {
      t: COPY.ar,
      row,
      busy: false,
      run: async () => true,
      locale: "ar",
    }),
  );

describe("SponsorshipAmountsAdmin version row", () => {
  it("shows masked authors, the four-eyes state, and a publish action for another admin", () => {
    const html = render(base);
    expect(html).toContain("a***@example.org");
    expect(html).toContain("b***@example.org");
    expect(html).toContain(COPY.ar.s_submitted);
    expect(html).toContain(COPY.ar.publish);
    expect(html).not.toContain(COPY.ar.waitOther);
    expect(html).toContain("min-h-11");
    expect(html).not.toMatch(/text-\[/);
  });

  it("tells the author to wait for another admin and offers no publish", () => {
    const html = render({ ...base, mine: true, can_publish: false });
    expect(html).toContain(COPY.ar.waitOther);
    expect(html).not.toContain(COPY.ar.publish);
  });

  it("shows the mode the approver publishes", () => {
    expect(render({ ...base, mode: "fixed" })).toContain(COPY.ar.m_fixed);
    expect(render(base)).toContain(COPY.ar.m_minimum);
  });

  it("a retired version offers no action", () => {
    const html = render({ ...base, status: "retired", retired_by: "c***@example.org" });
    expect(html).not.toContain("<button");
    expect(html).toContain("c***@example.org");
  });

  it("English copy has every Arabic key", () => {
    expect(Object.keys(COPY.en).sort()).toEqual(Object.keys(COPY.ar).sort());
  });
});
