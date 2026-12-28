import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HandoverForm } from "@/components/org/transfers/HandoverForm";
import OrgBatches from "@/components/org/transfers/OrgBatches";
import type { OrgBatch, OrgRow } from "@/lib/transfers";

const markHandover = vi.fn();
vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", async (real) => ({
  ...(await real<object>()),
  Link: () => null,
}));
vi.mock("@/lib/transfers.functions", async (real) => ({
  ...(await real<object>()),
  markHandover: (x: unknown) => markHandover(x),
}));

const row = (over: Partial<OrgRow>) =>
  ({
    id: "r1",
    line_no: 1,
    child: "خديجة",
    month: "2026-12",
    amount: 50,
    due: 45,
    step: "hand",
    ask: 25,
    status: "transferred",
    handed_on: "2026-12-05",
    handed_amount: 20,
    handed_currency: "USD",
    short: true,
    more: 25,
    parts: [],
    problem: null,
    return_pending: false,
    ...over,
  }) as OrgRow;
const drawn = async (over: Partial<OrgRow>, batch: Partial<OrgBatch> = {}) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  const client = new QueryClient();
  client.setQueryData(["org-transfers"], {
    ok: true,
    data: {
      batches: [
        {
          id: "b1",
          batch_no: "TB-000001",
          month: "2026-12",
          transferred_on: "2026-12-01",
          total: 50,
          currency: "USD",
          expected: 50,
          received_on: "2026-12-04",
          received_amount: 45,
          received_currency: "USD",
          waits: null,
          left: 25,
          leftover: 0,
          closed: false,
          rows: [row(over)],
          not_in: [],
          ...batch,
        } as unknown as OrgBatch,
      ],
      codes: {},
    },
  });
  let page!: ReactTestRenderer;
  await act(async () => {
    page = create(createElement(QueryClientProvider, { client }, createElement(OrgBatches)));
  });
  const found = (key: string) =>
    page.root.findAll((n) => typeof n.type === "string" && key in n.props);
  return { page, found };
};

/** سُلّم للأسرة بعضُ نصيبها ثم غابت: تقول الجهة إن الباقي تعذّر، ولا يُمحى ما سلّمته. */
describe("باقي نصيب أسرةٍ عند الجهة", () => {
  beforeEach(() =>
    markHandover.mockReset().mockResolvedValue({ ok: true, data: { problem: "x" } }),
  );

  it("زرّ «تعذّر تسليم الباقي» يرسل الباقي وحده، لا سحبَ ما سُلّم", async () => {
    const { page, found } = await drawn({});
    const cannot = found("data-cannot");
    expect(cannot).toHaveLength(1);
    expect(JSON.stringify(page.toJSON())).toContain("تعذّر تسليم الباقي");
    await act(async () => cannot[0]?.props["onClick"]());
    const why = page.root.findAll((n) => n.type === "input" && n.props["type"] === "radio");
    await act(async () => why[0]?.props["onChange"]());
    await act(async () =>
      found("data-problem-form")[0]?.props["onSubmit"]({ preventDefault() {} }),
    );
    expect(markHandover).toHaveBeenCalledWith({
      data: { row: "r1", problem: "family_unreachable", rest: true },
    });
  });

  it("وتصحيحُ ما سُلّم كاملاً لا يحمل زرّاً يمحوه: يُسحب من بابه", async () => {
    const { found } = await drawn({ step: "check", handed_amount: 45, short: false, more: null });
    expect(found("data-org-row")[0]?.props["data-state"]).toBe("sent");
    await act(async () => found("data-row-toggle")[0]?.props["onClick"]());
    expect(found("data-handover-form")).toHaveLength(1);
    expect(found("data-cannot")).toHaveLength(0);
  });

  it("ومن تُنتظر بباقيها تبقى في تحويلٍ اكتمل، بما بقي لها", async () => {
    const { page, found } = await drawn(
      {
        status: "delivered",
        step: "waits",
        rest: "waiting",
        short: false,
        problem: "family_unreachable",
      },
      { closed: true },
    );
    expect(found("data-org-row")[0]?.props["data-state"]).toBe("waiting");
    expect(JSON.stringify(page.toJSON())).toMatch(/25\.00/);
    await act(async () => found("data-row-toggle")[0]?.props["onClick"]());
    expect(found("data-handover-form")).toHaveLength(1);
  });

  it("ومن رُدّت صورة تسليمه الثاني وما وصل لم يُقبل: النموذج للثاني وحده، بمبلغ إيصاله لا بالأوّل", async () => {
    const { page, found } = await drawn(
      {
        handed_amount: 30,
        step: "photo",
        ask: 15,
        due: null,
        short: false,
        more: null,
        slip_refused: "لا يُقرأ التوقيع",
      },
      { waits: "short", left: 0 },
    );
    if (!found("data-handover-form").length)
      await act(async () => found("data-row-toggle")[0]?.props["onClick"]());
    // والمبلغ أعلى السطر مبلغُ الصورة المطلوبة، لا ما سبقها.
    const said = (n: ReactTestInstance): string =>
      n.children.map((x) => (typeof x === "string" ? x : said(x))).join(" ");
    expect(said(found("data-row-toggle")[0]!)).toMatch(/15\.00/);
    const form = page.root.findByType(HandoverForm);
    expect(form.props["add"]).toBe(true);
    const typed = form.findAll((n) => n.type === "input" && n.props["inputMode"] === "decimal");
    expect(typed.map((n) => n.props["value"])).toEqual(["15"]);
    expect(found("data-cannot")).toHaveLength(0);
  });
});
