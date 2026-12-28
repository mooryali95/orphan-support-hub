import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import OrgBatches from "@/components/org/transfers/OrgBatches";
import type { OrgBatch, OrgRow } from "@/lib/transfers";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));

const row = (n: number, amount: number, status: OrgRow["status"]) =>
  ({
    id: `r${n}`,
    line_no: n,
    child: "خديجة",
    month: "2026-12",
    amount,
    status,
    step: "done",
  }) as OrgRow;
const batch = (no: string, rows: OrgRow[]) =>
  ({
    id: no,
    batch_no: no,
    month: "2026-12",
    transferred_on: "2026-12-23",
    total: rows.reduce((a, r) => a + r.amount, 0),
    currency: "USD",
    closed: true,
    rows,
    not_in: [],
  }) as unknown as OrgBatch;

/** الجهة تفتح تحويلاتها السابقة: ما أعاده البنك لا يُقرأ كأنه وصلها. */
describe("تحويلاتٌ سابقة عند الجهة الميدانية", () => {
  const client = new QueryClient();
  client.setQueryData(["org-transfers"], {
    ok: true,
    data: {
      batches: [
        batch("TB-000001", [row(1, 50, "delivered")]),
        batch("TB-000002", [row(2, 45, "returned")]),
        batch("TB-000003", [row(3, 45, "returned"), row(4, 60, "delivered")]),
      ],
      codes: {},
    },
  });
  const items = renderToString(
    createElement(QueryClientProvider, { client }, createElement(OrgBatches)),
  )
    .replace(/<!-- -->/g, "")
    .split("<li ")
    .slice(1)
    .map((x) => `<li ${x}`.replace(/<[^>]*>/g, " ").replace(/[\u2066-\u2069]/g, ""));

  it("ما عاد كلّه يقول إنه عاد ولا شيء على الجهة فيه، وما عاد بعضه يقول كم", () => {
    expect(items).toHaveLength(3);
    expect(items[0]).not.toContain("عاد");
    expect(items[1]).toContain("عاد كلّه إلى الندوة، ولا شيء عليكم فيه.");
    expect(items[2]).toMatch(/عاد منه .?45\.00.*إلى الندوة/);
  });
});

/** ما يقوله الخادم له طريقٌ وزرّ: `org_batch_late` يقبل كلّ تحويلٍ اكتمل، ومنه ما بقي فيه نصيب أسرةٍ تُنتظر. */
describe("مالٌ وصل بعد أن اكتمل التحويل", () => {
  const drawn = async (over: Partial<OrgBatch>, last: OrgRow["status"]) => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const client = new QueryClient();
    const one = batch("TB-000004", [
      row(1, 50, "delivered"),
      {
        ...row(2, 50, last),
        handed_on: null,
        step: last === "waiting_family" ? "waits" : "done",
      },
    ]);
    const got = { received_on: "2026-12-24", received_currency: "USD", expected: 100 };
    client.setQueryData(["org-transfers"], {
      ok: true,
      data: { batches: [{ ...one, ...got, received_amount: 90, ...over }], codes: {} },
    });
    let page!: ReactTestRenderer;
    await act(async () => {
      await import("@/components/org/transfers/OrgExtras");
      page = create(createElement(QueryClientProvider, { client }, createElement(OrgBatches)));
    });
    return page.root.findAll((n) => n.type === "button" && n.props["data-late"] === true).length;
  };

  it("زرُّه في كلّ تحويلٍ اكتمل، ومنه ما ينتظر أسرة", async () => {
    expect(await drawn({}, "delivered")).toBe(1);
    expect(await drawn({}, "waiting_family")).toBe(1);
  });

  it("ولا يظهر حين وصل كلّ ما أُرسل، ولا قبل أن يكتمل", async () => {
    expect(await drawn({ received_amount: 100 }, "waiting_family")).toBe(0);
    expect(await drawn({ closed: false }, "waiting_family")).toBe(0);
  });
});
