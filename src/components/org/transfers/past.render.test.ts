import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import OrgBatches from "@/components/org/transfers/OrgBatches";
import type { OrgBatch, OrgRow } from "@/lib/transfers";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));

const row = (n: number, amount: number, status: OrgRow["status"]) =>
  ({ id: `r${n}`, line_no: n, child: "خديجة", month: "2026-12", amount, status }) as OrgRow;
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
