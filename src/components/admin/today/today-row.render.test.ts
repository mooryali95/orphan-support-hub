import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { QueueItem } from "./queue";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
}));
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

const { Row } = await import("./TodayRow");

const NOW = Date.parse("2026-12-23T09:00:00Z");
const subtitle =
  "غادر الطفل ولم يُرسل ما دُفع له · ردّوه إلى صاحبه، أو انتظروا بسبب · 45.50 USD · شهر 2026-11";
const item: QueueItem = {
  key: "inbox:1",
  source: "inbox",
  kind: "money_issue",
  id: "1",
  country_code: null,
  orphan_id: null,
  title: "سمية",
  subtitle,
  created_at: "2026-12-23T08:00:00Z",
  severity: "normal",
  mine: null,
  can_settle: true,
  inbox: {
    kind: "money_issue",
    id: "1",
    title: "سمية",
    subtitle,
    created_at: "2026-12-23T08:00:00Z",
  },
};

describe("صفّ «اليوم»", () => {
  const noop = () => {};
  const html = renderToStaticMarkup(
    createElement(Row, {
      it: item,
      idx: 0,
      active: true,
      now: NOW,
      busy: false,
      onFocus: noop,
      onOpen: noop,
      onSettle: noop,
    }),
  );

  it("سطر المال كاملٌ: المبلغ والشهر في آخره كانا يُقصّان على الجوال وسطح المكتب", () => {
    expect(html).not.toMatch(/\btruncate\b/);
    expect(html).toContain("45.50");
    expect(html).toContain("نوفمبر 2026");
  });

  it("ولا رمزَ عملةٍ خاماً ولا شهراً برقمه", () => {
    expect(html).not.toMatch(/USD|2026-11/);
  });
});
