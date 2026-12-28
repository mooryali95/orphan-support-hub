import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/locale";

import type { QueueItem } from "../today/queue";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
}));
vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
// رأس اللوح يحتاج لوحاً مفتوحاً، ولا لوح في الاختبار.
vi.mock("@/components/ui/sheet", () => {
  const Plain = ({ children, className }: { children?: ReactNode; className?: string }) =>
    createElement("div", { className }, children);
  return {
    Sheet: Plain,
    SheetContent: Plain,
    SheetDescription: Plain,
    SheetHeader: Plain,
    SheetTitle: Plain,
  };
});

const { DecisionPanel } = await import("../DecisionInbox");
const { Head } = await import("../today/TodayDetail");

const read = (el: ReactNode, qc = new QueryClient()) =>
  renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, el))
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u2066-\u2069\u200e\u200f]/g, "");

it("اسمُ البند لا يمرّ تحت علامة الإغلاق: العلامة في اليمين، والحيّز في اليمين", () => {
  const sheet = readFileSync("src/components/ui/sheet.tsx", "utf8");
  expect(sheet).toContain("absolute right-4 top-4");
  const item = {
    kind: "office_report",
    id: "1",
    title: "يونس",
    subtitle: "",
    created_at: "2026-12-23T11:32:32Z",
  } as const;
  for (const el of [
    createElement(DecisionPanel, { item, onDone: () => {} }),
    createElement(Head, { item: { ...item, key: "inbox:1" } as unknown as QueueItem }),
  ]) {
    const html = renderToStaticMarkup(
      createElement(QueryClientProvider, { client: new QueryClient() }, el),
    );
    expect(html.match(/^<div class="([^"]*)"/)![1]).toMatch(/\bpr-10\b/);
  }
});

it("ونوعُ البند في لوحه بلغة قارئه، كما في صفّه", () => {
  const item = { kind: "money_issue", id: "m1", title: "", subtitle: "", created_at: "" } as const;
  const text = read(
    createElement(LocaleProvider, {
      locale: "en",
      children: createElement(DecisionPanel, { item, onDone: () => {} }),
    }),
  );
  expect(text).toContain("Money issue");
  expect(text).not.toContain("مال يحتاج قراراً");
});

it("لوح التعهّد لا يُظهر رمزاً من القاعدة ولا تاريخاً خاماً", () => {
  const item = {
    kind: "pledge",
    id: "p1",
    title: "تبرع عيني",
    subtitle: "250 USD · country",
    created_at: "2026-12-23T11:32:32Z",
  } as const;
  const qc = new QueryClient();
  qc.setQueryData(
    ["decision-context", "pledge", "p1"],
    JSON.stringify({
      kind: "in_kind",
      target_type: "country",
      country_code: "SN",
      amount: 250,
      currency: "USD",
      status: "pending",
      created_at: "2026-12-23T11:32:32.262016+00:00",
    }),
  );
  const text = read(createElement(DecisionPanel, { item, onDone: () => {} }), qc);
  expect(text).toContain("السنغال");
  expect(text).toMatch(/250\s\$/);
  expect(text).not.toMatch(/in_kind|pending|country|T11:32|\bSN\b/);
});

it.each([
  ["discrepancy", "اختلافٌ من wamy", /wamy/],
  ["unlock", "طلب فكّ · unlock · 0/2", /unlock|0\/2/],
] as const)("لوح «%s» يقرأ سطره كما تقرؤه القائمة", (kind, subtitle, raw) => {
  const inbox = { kind, id: "1", title: "سلمان", subtitle, created_at: "2026-12-23T11:32:32Z" };
  const item = { ...inbox, key: "inbox:1", country_code: null, inbox } as unknown as QueueItem;
  const text = read(createElement(Head, { item }));
  expect(text).toContain("سلمان");
  expect(text).not.toMatch(raw);
});

it("ما يُغلقه خبرُ المزوّد وحده لا زرَّ يُغلقه بملاحظة", () => {
  const item = { kind: "money_issue", id: "m1", title: "", subtitle: "", created_at: "" } as const;
  const sheet = (kind: string) => {
    const qc = new QueryClient();
    qc.setQueryData(["money-issue-kind", "m1", ""], kind);
    return read(createElement(DecisionPanel, { item, onDone: () => {} }), qc);
  };
  for (const kind of ["second_subscription", "charge_stop_failed"]) {
    expect(sheet(kind)).toContain("يُغلق البند وحده");
    expect(sheet(kind)).not.toContain("أُغلق: عولج");
  }
  for (const kind of [
    "child_exit",
    "charge_after_end",
    "charge_stop_lifted_quiet",
    "refund_twice",
  ]) {
    expect(sheet(kind)).toContain("أُغلق: عولج");
    expect(sheet(kind)).not.toContain("كسبنا المنازعة");
  }
  // إغلاقُ بند المنازعة حُكمٌ فيها، لا علاجٌ لما حولها: زرُّه يقول ذلك، فلا يضيع موضعُ كسبها بضغطةٍ قالت غيره.
  for (const kind of ["payment_disputed", "refund_twice_disputed"]) {
    expect(sheet(kind)).toContain("كسبنا المنازعة");
    expect(sheet(kind)).toContain("خسرنا المنازعة");
    expect(sheet(kind)).not.toContain("أُغلق: عولج");
  }
});

it("بندٌ أغلقه مديرٌ ثم عاد يعرض إغلاقه الأوّل: يومَه ومبلغَه وما كُتب", () => {
  const closed = { note: "استردّ الكافل ما زاد", at: "2026-12-20T22:30:00Z" };
  const sheet = (before?: { amount?: number; currency?: string } & typeof closed) => {
    const item = {
      kind: "money_issue",
      id: "m1",
      title: "",
      subtitle: "",
      created_at: "",
    } as const;
    const qc = new QueryClient();
    qc.setQueryData(["money-issue-kind", "m1", ""], "refund_twice");
    return read(
      createElement(DecisionPanel, {
        item: { ...item, ...(before && { closed: before }) },
        onDone: () => {},
      }),
      qc,
    );
  };
  expect(sheet({ ...closed, amount: 20, currency: "USD" })).toMatch(
    /أغلقه مدير من قبل في 21[^،]*2026 وكان [^،]*20[^،]*، وكتب:\s+استردّ الكافل ما زاد/,
  );
  // عاد كلُّه إلينا بعد إغلاقه: يُقال ما كُتب، ولا يُقال مبلغٌ كأنه سُوّي.
  expect(sheet(closed)).toMatch(/أغلقه مدير من قبل في 21[^،]*2026، وكتب:\s+استردّ الكافل ما زاد/);
  expect(sheet()).not.toContain("أغلقه مدير من قبل");
});
