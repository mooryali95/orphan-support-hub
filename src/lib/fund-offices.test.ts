/** قراءة مكاتب الندوة: ما تعذّر يُرمى فتقوله الورقة، ولا يعود قائمةً فارغة كأنّ لا مكتب. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  answer: { data: [] as unknown, error: null as { message: string } | null },
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b = { validator: () => b, handler: (fn: unknown) => fn };
    return b;
  },
}));
vi.mock("@/lib/protection.functions", () => ({
  publicClient: () => ({ rpc: async () => h.answer }),
}));

const { getFundOffices } = await import("./fund-offices.functions");
const read = () =>
  (getFundOffices as unknown as (a: { data: { country: string } }) => Promise<unknown>)({
    data: { country: "PK" },
  });

beforeEach(() => {
  h.answer = { data: [], error: null };
});

describe("getFundOffices", () => {
  it("returns the offices, and an empty list only when the read says so", async () => {
    expect(await read()).toEqual([]);
    h.answer = { data: [{ id: "o1", name: "A" }], error: null };
    expect(await read()).toEqual([{ id: "o1", name: "A" }]);
  });

  it("throws when the read failed", async () => {
    h.answer = { data: null, error: { message: "connection refused" } };
    await expect(read()).rejects.toThrow("fund_offices_unavailable");
  });
});
