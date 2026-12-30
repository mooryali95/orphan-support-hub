import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import type { OpenPledge } from "@/lib/workspaces.functions";

import { OfficePledges } from "./OfficePledges";

const rows = vi.hoisted(() => ({ list: [] as unknown[] | undefined, more: {} as object }));
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<typeof import("@tanstack/react-start")>()),
  useServerFn: () => vi.fn(),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: rows.list, ...rows.more }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/workspaces.functions", () => ({
  getOfficeOpenPledges: vi.fn(),
  recordPledgeDelivery: vi.fn(),
  useWorkspaceLabels: () => ({ kind: { in_kind: "عيني" }, target: { country: "دولة" } }),
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const row: OpenPledge = {
  id: "p1",
  kind: "in_kind",
  target_type: "country",
  target: "سريلانكا",
  amount: 60,
  currency: "USD",
  status: "fulfilled",
  created_at: "2026-10-05T10:00:00Z",
  last_stage: null,
};

async function shown(level: string | null) {
  rows.list = [{ ...row, level }];
  let r: ReactTestRenderer | undefined;
  await act(async () => {
    r = create(createElement(OfficePledges, { officeId: "o1", canWrite: false }));
  });
  const text = JSON.stringify(r!.toJSON());
  await act(async () => r!.unmount());
  return text;
}

describe("the office queue says the level the donor chose", () => {
  it("names a gift to this office and one at WAMY's discretion, not only the country", async () => {
    expect(await shown("wamy_general")).toContain("عامّ بتقدير الندوة");
    const office = await shown("office");
    expect(office).toContain("مكتب الندوة");
    expect(office).not.toContain('"دولة"');
    expect(await shown("country")).toContain('"دولة"');
    expect(await shown(null)).toContain('"دولة"');
  });
});

describe("a queue that was not read is never shown as empty", () => {
  async function text(more: object) {
    rows.list = undefined;
    rows.more = more;
    let r: ReactTestRenderer;
    await act(async () => {
      r = create(createElement(OfficePledges, { officeId: "o1", canWrite: false }));
    });
    const out = JSON.stringify(r!.toJSON());
    await act(async () => r!.unmount());
    rows.more = {};
    return out;
  }

  it("says the read failed, and shows a skeleton while it loads", async () => {
    const failed = await text({ isError: true });
    expect(failed).toContain("تعذّرت قراءة التعهّدات");
    expect(failed).not.toContain("لا تعهّدات مفتوحة");
    expect(await text({ isPending: true })).not.toContain("لا تعهّدات مفتوحة");
  });
});
