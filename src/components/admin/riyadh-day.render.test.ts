import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SOURCE = {
  kind: "pledge",
  id: "p1",
  ref: "ABCD1234",
  level: "country",
  currency: "USD",
  amount: 100,
  remaining: 100,
};
vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: () => async () => ({ ok: true, data: { items: [SOURCE] } }),
}));
vi.mock("@/lib/demo-mode", () => ({ useDemo: () => false }));
vi.mock("@/lib/data-port", () => ({
  useDataKey: (k: unknown) => k,
  useDataFn: () => async () => ({ ok: true, data: { max_age_days: 7, rates: [] } }),
}));

const { default: FxRatesAdmin } = await import("@/components/admin/payments/FxRatesAdmin");
const { default: FundAllocationsAdmin } = await import("@/components/admin/FundAllocationsAdmin");

/** الساعة 00:30 في الرياض من اليوم الثاني، وما زال التوقيت العالمي في الأوّل. */
const AFTER_MIDNIGHT = new Date("2027-03-01T21:30:00Z");

async function open(view: ComponentType): Promise<ReactTestRenderer> {
  let page!: ReactTestRenderer;
  await act(async () => {
    page = create(
      createElement(QueryClientProvider, { client: new QueryClient() }, createElement(view)),
    );
  });
  for (let i = 0; i < 5; i++)
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  return page;
}
const day = (page: ReactTestRenderer) =>
  page.root.findAll((n) => n.type === "input" && n.props["type"] === "date").map((n) => n.props);

describe("حقل اليوم في لوحات الإدارة يبدأ بيوم الرياض", () => {
  beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AFTER_MIDNIGHT);
  });
  afterEach(() => vi.useRealTimers());

  it("سعر الصرف: التاريخ وحدّه الأعلى", async () => {
    expect(day(await open(FxRatesAdmin))).toEqual([
      expect.objectContaining({ value: "2027-03-02", max: "2027-03-02" }),
    ]);
  });

  it("تاريخ الصرف في تخصيص الدعم", async () => {
    const page = await open(FundAllocationsAdmin);
    const code = page.root.find((n) => n.type === "input" && n.props["maxLength"] === 2);
    await act(async () => code.props["onChange"]({ target: { value: "LK" } }));
    const load = page.root.find(
      (n) => n.type === "button" && n.children.join("") === "اعرض المصادر المدفوعة",
    );
    await act(async () => load.props["onClick"]());
    expect(day(page)).toEqual([expect.objectContaining({ value: "2027-03-02" })]);
  });
});
