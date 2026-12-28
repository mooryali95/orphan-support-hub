import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ReturnForm } from "@/components/admin/transfers/BatchLines";
import { ArrivedCheck } from "@/components/admin/transfers/BatchSettle";
import { ShortfallStep } from "@/components/admin/transfers/ShortfallStep";
import type { BatchLine, BatchScreen } from "@/lib/transfers";

const sent = vi.fn();
vi.mock("@/lib/transfers.functions", async (real) => ({
  ...(await real<object>()),
  acceptTransferReceived: (x: unknown) => sent("accept", x),
  proposeTransferShortfall: (x: unknown) => sent("shortfall", x),
  proposeTransferReturn: (x: unknown) => sent("return", x),
}));

const screen = {
  batch: {
    id: "b1",
    currency: "USD",
    total: 150,
    received_state: "short",
    received_amount: 135,
    received_currency: "USD",
    received_rate: null,
    platform_rate: null,
  },
  expected: 150,
  asks: { why: "short", before: null, over: [], less: 3, empty: 0, view: "seen-135" },
  account: { leftover: 5, undistributed: 5, waiting: 0, open_rows: 0, before_gap: 0, back: null },
  can: { accept_received: true, propose_return: true },
  lines: [],
} as unknown as BatchScreen;
const accepted = {
  ...screen,
  batch: { ...screen.batch, received_state: "accepted" },
  asks: null,
} as unknown as BatchScreen;
const back = {
  id: "l1",
  line_no: 1,
  sent: 50,
  row: {
    id: "r1",
    status: "returned",
    step: "gap",
    due: 45,
    came: 38,
    ask: 7,
    ask_currency: "USD",
  },
};

/** يُفتح الزرّ ويُكتب السبب ويُرسل، كما يفعل من يقرّر. */
const press = async (step: ReactElement) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  const client = new QueryClient();
  const reread = vi.spyOn(client, "invalidateQueries");
  let page!: ReactTestRenderer;
  await act(async () => {
    page = create(createElement(QueryClientProvider, { client }, step));
  });
  const one = (key: string) =>
    page.root.find((n) => typeof n.type === "string" && n.props[key] !== undefined).props;
  await act(async () => one("data-reason-step")["onClick"]());
  await act(async () => one("data-reason-form")["onSubmit"]({ preventDefault() {} }));
  return {
    text: JSON.stringify(page.toJSON()).replace(/[\u2066-\u2069]/g, ""),
    reread: reread.mock.calls.map(([x]) => x?.queryKey?.[0]),
  };
};

describe("القرار يحمل ما رآه صاحبه", () => {
  beforeEach(() =>
    sent.mockReset().mockResolvedValue({ ok: false, error: "stale_view", more: {} }),
  );
  const onDone = async () => {};

  it("تغيّر المبلغ والشاشة مفتوحة: يُقال ذلك، ويُقرأ من جديد، ولا يُغلق الحقل", async () => {
    const { text, reread } = await press(createElement(ArrivedCheck, { screen, onDone }));
    expect(sent).toHaveBeenCalledWith("accept", {
      data: { id: "b1", reason: "", view: "seen-135" },
    });
    expect(text).toContain("تغيّر ما على الشاشة بعد أن فتحتها");
    expect(text).toContain("data-reason-form");
    expect(reread).toEqual(["transfer-batch", "transfers"]);
  });

  it("والنقص بالمبلغ الذي قالته جملتُه: ما ينقص هذا الطفل كما قاله الخادم", async () => {
    await press(
      createElement(ShortfallStep, { screen: accepted, line: back as BatchLine, onDone }),
    );
    expect(sent).toHaveBeenCalledWith("shortfall", { data: { row: "r1", reason: "", seen: 7 } });
  });

  it("وباقي التحويل بالمبلغ الذي فوق زرّه", async () => {
    await press(
      createElement(ReturnForm, { target: { batch: "b1" }, currency: "USD", amount: 5, onDone }),
    );
    expect(sent.mock.calls[0]?.[1]).toMatchObject({ data: { batch: "b1", seen: 5 } });
  });

  it("ومن قُبل عنده المبلغ نفسه من قبل يُقال له ذلك وسببُ السؤال", async () => {
    const said = "قُبل هذا المبلغ نفسه من قبل، ويُسأل عنه ثانيةً لما كُتب بعده.";
    const asks = { ...screen.asks, same: true } as BatchScreen["asks"];
    const again = await press(
      createElement(ArrivedCheck, { screen: { ...screen, asks } as BatchScreen, onDone }),
    );
    expect(again.text).toContain(said);
    const first = await press(createElement(ArrivedCheck, { screen, onDone }));
    expect(first.text).not.toContain(said);
  });
});
