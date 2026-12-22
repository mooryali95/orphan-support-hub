import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentProps } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PayRoutePanel } from "./PayRoutePanel";

/*
 * طرق المبلغ السابق تبقى مكانها ريثما تُقرأ طرق الجديد، والصفحة لا تأخذ منها شيئاً قبل الجواب؛
 * وقراءةٌ تعذّرت تُقال وتُعاد، ولا تُقال «لا طريقة». ولا يُقال «يُحصَّل» حيث لا طريقة.
 */
const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/data-port", () => ({
  useDataFn: () => read,
  useDataKey: (key: readonly unknown[]) => key,
}));
vi.mock("@/lib/demo-mode", () => ({ useDemo: () => false }));
vi.mock("@/lib/locale", async (original) => ({
  ...(await original<typeof import("@/lib/locale")>()),
  useCopy: (copy: { en: unknown }) => copy.en,
  useLocale: () => "en",
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const card = (method: string, label_en: string) => ({
  provider: "creem",
  method,
  label_ar: label_en,
  label_en,
});
const answer = (featured: unknown[], currencies = ["USD"]) => ({
  country: "GB",
  source: "default",
  version: 1,
  scope: "DEFAULT",
  featured,
  others: [],
  currencies,
  suggestedCurrency: null,
});

type Props = ComponentProps<typeof PayRoutePanel>;
const onMethod = vi.fn();
const onState = vi.fn();
let client: QueryClient;
let view: ReactTestRenderer;
const element = (more: Partial<Props>) =>
  createElement(
    QueryClientProvider,
    { client },
    createElement(PayRoutePanel, {
      amount: 50,
      currency: "USD",
      recurring: false,
      onMethod,
      onState,
      ...more,
    }),
  );
/** the options answer when the test says so; the exchange rate is never asked for here */
let answers: Array<{ ok: (v: unknown) => void; no: (e: Error) => void }> = [];
const settle = (fn: () => void) =>
  act(async () => {
    fn();
    // the client answers its observers a tick later, and asks again a tick after a failure
    for (let tick = 0; tick < 3; tick++) await new Promise((r) => setTimeout(r, 0));
  });
const text = () =>
  JSON.stringify(view.toJSON(), (k, v) => (k === "props" ? undefined : v)).replace(
    /[\u2066-\u2069]/g,
    "",
  );
const state = () => onState.mock.lastCall![0];

beforeEach(async () => {
  answers = [];
  onMethod.mockReset();
  onState.mockReset();
  read.mockReset();
  read.mockImplementation((input: { data: Record<string, unknown> }) =>
    "audience" in input.data
      ? new Promise((ok, no) => answers.push({ ok, no }))
      : Promise.resolve(null),
  );
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  await act(async () => {
    view = create(element({}));
  });
});
afterEach(async () => {
  await act(async () => view.unmount());
  client.clear();
});

describe("the pay panel while it reads", () => {
  it("keeps the last methods on screen for a new amount, and gives the page none of them", async () => {
    expect(state().loaded).toBe(false);
    expect(text()).not.toContain("You are charged");
    await settle(() => answers[0]!.ok(answer([card("card", "Card")])));
    expect(state()).toMatchObject({ loaded: true, online: true, currency: "USD", country: "GB" });
    expect(onMethod.mock.lastCall![0]).toMatchObject({ provider: "creem", method: "card" });

    await act(async () => view.update(element({ amount: 100 })));
    expect(answers).toHaveLength(2);
    expect(text()).toContain("Card");
    expect(text()).toContain("$100");
    expect(state()).toMatchObject({ loaded: false, online: false, failed: false });
    expect(onMethod.mock.lastCall![0]).toBeNull();

    await settle(() => answers[1]!.ok(answer([card("wallet", "Wallet")])));
    expect(text()).toContain("Wallet");
    expect(text()).not.toContain('"Card"');
    expect(onMethod.mock.lastCall![0]).toMatchObject({ method: "wallet" });
  });

  it("with no method it promises no charge, and leaves the reason to a sheet that says it", async () => {
    await settle(() => answers[0]!.ok(answer([], ["EUR"])));
    expect(text()).toContain("No online payment method is available");
    expect(text()).not.toMatch(/charged/);
    await act(async () => view.update(element({ explained: true })));
    expect(text()).not.toContain("No online payment method is available");
  });

  it("a read that fails twice is said to have failed, and is read again on request", async () => {
    await settle(() => answers[0]!.no(new Error("network")));
    await settle(() => answers[1]!.no(new Error("network")));
    expect(state()).toMatchObject({ loaded: false, failed: true });
    expect(text()).toContain("Payment methods could not be loaded.");
    expect(text()).not.toMatch(/No online payment method|charged/);
    await settle(() => state().retry());
    expect(state()).toMatchObject({ loaded: false, failed: false });
    await settle(() => answers[2]!.ok(answer([card("card", "Card")])));
    expect(state()).toMatchObject({ loaded: true, online: true, failed: false });
    expect(text()).not.toContain("could not be loaded");
  });
});
