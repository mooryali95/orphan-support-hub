import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain["middleware"] = () => chain;
    chain["validator"] = () => chain;
    chain["handler"] = (fn: unknown) => fn;
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { getDecisionInbox } = await import("./inbox.functions");
const read = (answer: { data: unknown; error: { message: string } | null }) =>
  (getDecisionInbox as unknown as (a: unknown) => Promise<unknown>)({
    context: { supabase: { rpc: async () => answer } },
  });

describe("صندوق القرارات", () => {
  it("عطلُه يعود عطلاً: لا يُقرأ «لا شيء ينتظرك» وفيه ردٌّ ومنازعة", async () => {
    await expect(
      read({ data: null, error: { message: "cannot extract elements from a scalar" } }),
    ).rejects.toThrow("decision_inbox_failed");
  });

  it("والفراغ فراغ، والبنود كما هي", async () => {
    await expect(read({ data: null, error: null })).resolves.toEqual([]);
    await expect(read({ data: [{ kind: "org" }], error: null })).resolves.toEqual([
      { kind: "org" },
    ]);
  });
});
