import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GuestReviewItem } from "@/lib/guest-review.functions";
import type { InboxItem } from "@/lib/inbox.functions";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal("requestAnimationFrame", () => 0);
vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/components/ui/sheet", () => {
  const Plain = ({ children }: { children?: ReactElement }) =>
    createElement("div", null, children ?? null);
  return { SheetDescription: Plain, SheetHeader: Plain, SheetTitle: Plain };
});
const [sent, shown, listed] = [vi.fn(), vi.fn(), vi.fn()];
vi.mock("@/lib/inbox.functions", async (real) => ({
  ...(await real<object>()),
  resolveMoneyIssue: (x: unknown) => sent("close", x),
  markDisputeWon: (x: unknown) => sent("won", x),
  getMoneyIssueKind: () => shown(),
}));
vi.mock("@/lib/guest-review.functions", async (real) => ({
  ...(await real<object>()),
  resolveGuestReview: (x: unknown) => sent("guest", x),
  listGuestReviews: () => listed(),
  listClaimTransfers: async () => ({ allowed: true, rows: [], more: false }),
}));

const { DecisionPanel } = await import("../DecisionInbox");
const { Decide, GuestReviewPanel } = await import("../GuestReviewPanel");

const onDone = vi.fn();
const issue = (view: string) =>
  createElement(DecisionPanel, {
    item: {
      kind: "money_issue",
      id: "m1",
      title: "",
      subtitle: "",
      created_at: "",
      view,
    } as InboxItem,
    onDone,
  });
const row = (view: string, status: string) =>
  createElement(Decide, { item: { id: "g1", status, view } as GuestReviewItem, onDone });

const open = async (first: ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const reread = vi.spyOn(client, "invalidateQueries");
  const wrap = (el: ReactElement) => createElement(QueryClientProvider, { client }, el);
  let page!: ReactTestRenderer;
  await act(async () => void (page = create(wrap(first))));
  const settle = () => act(async () => void (await new Promise((r) => setTimeout(r))));
  await settle();
  const buttons = () => page.root.findAll((n) => n.type === "button");
  return {
    settle,
    show: (el: ReactElement) => act(async () => page.update(wrap(el))),
    write: () =>
      act(async () =>
        page.root
          .find((n) => n.type === "textarea")
          .props["onChange"]({ target: { value: "نظرتُ في لوحة المزوّد" } }),
      ),
    press: (i: number) => act(async () => buttons()[i]!.props["onClick"]()),
    off: () => buttons().map((b) => Boolean(b.props["disabled"])),
    text: () => JSON.stringify(page.toJSON()),
    note: () => page.root.find((n) => n.type === "textarea").props["value"],
    reread: () => reread.mock.calls.map(([x]) => x?.queryKey?.[0]),
  };
};
const said = "تغيّر ما على الشاشة بعد أن فتحتها، فلم يُسجَّل شيء. حدّثناها.";

describe("ما يُغلق باليد يحمل ما رآه صاحبه", () => {
  beforeEach(() => {
    sent.mockReset().mockResolvedValue({ ok: false, error: "stale_view" });
    shown.mockReset().mockResolvedValue("refund_twice");
    onDone.mockReset();
  });

  it("بندُ المال: يُقال إنه تغيّر، ويُقرأ هو ونوعُه من جديد، وتبقى الملاحظة، ويُقرَّر على ما صار إليه", async () => {
    const page = await open(issue("seen-20"));
    expect(page.text()).not.toContain("كسبنا المنازعة");
    await page.write();
    await page.press(0);
    expect(sent).toHaveBeenLastCalledWith("close", {
      data: { id: "m1", note: "نظرتُ في لوحة المزوّد", view: "seen-20" },
    });
    expect(page.text()).toContain(said);
    expect(page.reread()).toEqual(["decision-inbox"]);
    expect(onDone).not.toHaveBeenCalled();

    // وصل البند كما صار: لا زرَّ يُضغط حتى يُعرف نوعُه الآن.
    let answer!: (kind: string) => void;
    shown.mockReturnValue(new Promise((r) => (answer = r)));
    await page.show(issue("seen-50"));
    expect(page.off()).toEqual([true]);
    answer("refund_twice_disputed");
    // الجواب يصل الشاشة بعد دورةٍ أو أكثر من دورات المتصفّح: يُنتظر أثرُه لا زمنٌ بعينه.
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.off()).toEqual([false, false]);
    });
    expect(page.text()).toContain("كسبنا المنازعة");
    expect(page.note()).toBe("نظرتُ في لوحة المزوّد");
    sent.mockResolvedValue({ ok: true });
    await page.press(0);
    expect(sent).toHaveBeenLastCalledWith("won", {
      data: expect.objectContaining({ view: "seen-50" }),
    });
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("وصفُّ الضيف كذلك", async () => {
    const page = await open(row("seen-paid", "claimed"));
    await page.write();
    await page.press(0);
    expect(sent).toHaveBeenLastCalledWith("guest", {
      data: {
        guestId: "g1",
        action: "acknowledge",
        note: "نظرتُ في لوحة المزوّد",
        view: "seen-paid",
      },
    });
    expect(page.text()).toContain(said);
    expect(page.reread()).toEqual(["guest-reviews"]);
    expect(onDone).not.toHaveBeenCalled();
    await page.show(row("seen-disputed", "disputed"));
    expect(page.text()).toContain("كسبنا المنازعة");
    sent.mockResolvedValue({ ok: true });
    await page.press(1);
    expect(sent.mock.lastCall?.[1]).toMatchObject({
      data: { action: "dispute_won", view: "seen-disputed" },
    });
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("نوعُ البند لم يُقرأ: لا زرَّ يُغلقه، بل إعادةُ محاولة", async () => {
    shown.mockRejectedValue(new Error("money_issue_kind_unread"));
    const page = await open(issue("seen-50"));
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.text()).toContain("أعد المحاولة");
    });
    expect(page.text()).not.toContain("أُغلق: عولج");
  });

  const guest = {
    id: "g1",
    status: "disputed",
    view: "seen",
    updated_at: "2026-12-20T10:00:00Z",
    paid_amount: 50,
    paid_currency: "USD",
    refunded_amount: 0,
  } as unknown as GuestReviewItem;
  const press = async () => {
    listed.mockResolvedValue({ allowed: true, rows: [guest] });
    const page = await open(createElement(GuestReviewPanel));
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.text()).toContain("قرار");
    });
    await page.press(0);
    await page.write();
    return page;
  };

  it("سوّاه مديرٌ آخر فسقط صفُّه: يُقال فوق القائمة إن شيئاً لم يُسجَّل", async () => {
    const page = await press();
    listed.mockResolvedValue({ allowed: true, rows: [] });
    await page.press(1);
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.text()).toContain("سوّى مديرٌ آخر هذا الدعم قبلك");
    });
    expect(page.text()).not.toContain("خسرنا المنازعة");
  });

  it("ولم تُقرأ القائمة من جديد: لا يُقال «حدّثناها»", async () => {
    const page = await press();
    listed.mockRejectedValue(new Error("down"));
    await page.press(1);
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.text()).toContain("ولم نستطع تحديثها");
    });
    expect(page.text()).not.toContain(said);
  });
});
