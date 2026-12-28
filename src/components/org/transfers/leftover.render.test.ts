import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import OrgBatches from "@/components/org/transfers/OrgBatches";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));

/** ما بقي عند الجهة رقمٌ واحد تحسبه القاعدة (MP-30 في `money-places`): هنا يُعرض كما جاء، ولا يُعاد حسابه. */
const said = (undistributed: number, leftover: number, given = 7.5) => {
  const client = new QueryClient();
  const row = (n: number) => ({
    id: `r${n}`,
    line_no: n,
    child: "خديجة",
    month: "2026-12",
    amount: 7.51,
    due: 7.5,
    step: "done",
    status: n === 1 ? "delivered" : "returned",
    handed_on: n === 1 ? "2026-12-21" : null,
    handed_amount: n === 1 ? given : null,
    handed_currency: n === 1 ? "USD" : null,
  });
  client.setQueryData(["org-transfers"], {
    ok: true,
    data: {
      batches: [
        {
          id: "b1",
          batch_no: "TB-000001",
          month: "2026-12",
          transferred_on: "2026-12-19",
          total: 15.02,
          currency: "USD",
          received_on: "2026-12-20",
          received_amount: 15.01,
          received_currency: "USD",
          expected: 15.02,
          undistributed,
          leftover,
          closed: false,
          rows: [row(1), row(2)],
          not_in: [],
        },
      ],
      codes: {},
    },
  });
  const html = renderToString(
    createElement(QueryClientProvider, { client }, createElement(OrgBatches)),
  );
  return html
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u2066-\u2069]/g, "");
};

describe("ما يُطلب من الجهة إعادته", () => {
  it("رقمُ القاعدة، لا ما بقي عندها كلّه: السنتُ من التقريب ليس عليها", () => {
    const text = said(7.51, 7.5);
    expect(text).toMatch(/بقي عندكم .{0,4}7\.50/);
    expect(text).not.toMatch(/بقي عندكم .{0,4}7\.51/);
  });

  it("ولا يُطلب شيءٌ حين لا يبقى إلا التقريب", () => {
    expect(said(0.01, 0)).not.toContain("بقي عندكم");
  });

  it("ومن سُلّم له قبل أن يُصحَّح ما وصل: يُكتب ما سُلّم، لا نصيبُه بعد التصحيح", () => {
    const text = said(7.61, 7.6, 7.1);
    expect(text).toContain("7.10");
    expect(text.match(/7\.50/g)).toHaveLength(1);
  });
});
