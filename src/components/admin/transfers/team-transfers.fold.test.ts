import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeAll, describe, expect, it, vi } from "vitest";

const waiting = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/components/admin/transfers/TransferTurnsDoor", () => ({
  useTransferTurns: () => ({ count: waiting.n, waiting: false }),
}));
vi.mock("@/lib/demo-mode", () => ({ useDemo: () => false }));
vi.mock("@/components/admin/transfers/TransferBatches", () => ({ default: () => "the batch" }));

import TeamTransfers from "@/components/admin/transfers/TeamTransfers";

/**
 * المتصفّح يرسل «toggle» حين يُفتح القسم وحده، وقد يصل قبل أن تثبّت React الشجرة فيضيع. فلا يُعتمد عليه:
 * من أكّد آخر أسرةٍ يبقى أمامه «اكتمل التحويل»، ولا يُطوى القسم في وجهه.
 */
describe("the team's transfers, opened for a step", () => {
  beforeAll(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));

  it("stays open once the last step is done, and never opens itself without one", async () => {
    const view = () => createElement(TeamTransfers, { team: [{ code: "SN", role: "supervisor" }] });
    let page!: ReactTestRenderer;
    const show = async (n: number) => {
      waiting.n = n;
      await act(async () => {
        if (page) page.update(view());
        else page = create(view());
      });
      return page.root.findByType("details").props["open"] as boolean;
    };
    expect(await show(0)).toBe(false);
    expect(await show(2)).toBe(true);
    expect(await show(0)).toBe(true);
    // وما طواه القارئ بيده لا يُفتح عليه ثانية
    await act(async () =>
      page.root.findByType("details").props["onToggle"]({ currentTarget: { open: false } }),
    );
    expect(await show(3)).toBe(false);
  });

  it("the door at the top opens it however it was left, even when pressed before its code arrived", async () => {
    waiting.n = 1;
    const seen: string[] = [];
    const summary = { focus: () => seen.push("focus") };
    const createNodeMock = () => ({
      scrollIntoView: () => seen.push("scroll"),
      querySelector: () => summary,
    });
    const team = [{ code: "SN", role: "supervisor" }];
    let page!: ReactTestRenderer;
    const open = () => page.root.findByType("details").props["open"] as boolean;
    // ضُغط الباب والقسم لم يُركَّب بعد: يفتح حين يصل ويأتي إليه القارئ
    await act(async () => {
      page = create(createElement(TeamTransfers, { team, asked: 1 }), { createNodeMock });
    });
    expect(open()).toBe(true);
    expect(seen).toEqual(["scroll", "focus"]);
    await act(async () =>
      page.root.findByType("details").props["onToggle"]({ currentTarget: { open: false } }),
    );
    expect(open()).toBe(false);
    await act(async () => page.update(createElement(TeamTransfers, { team, asked: 2 })));
    expect(open()).toBe(true);
    expect(seen).toEqual(["scroll", "focus", "scroll", "focus"]);
  });
});
