import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain["middleware"] = () => chain;
    chain["validator"] = () => chain;
    chain["handler"] = () => async () => null;
    return chain;
  },
  createIsomorphicFn: () => ({
    client: () => ({ server: () => () => "ar" }),
    server: () => ({ client: () => () => "ar" }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { TransferReconcile } = await import("./TransferReconcile");
const { RECONCILE_COPY } = await import("./transfer-reconcile-copy");
const c = RECONCILE_COPY.ar;

const ID = "11111111-1111-4111-8111-111111111111";
function show(recorded: "mine" | "other" | null) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(
    ["decision-context", "transfer", ID],
    JSON.stringify({
      sponsorship_id: ID,
      reference: "11111111",
      amount: 187.5,
      currency: "SAR",
      type: "monthly",
      created_at: "2026-12-01T08:00:00Z",
      person_name: "كافل",
      person_email: "k@example.test",
      code: "SN-1",
      name: "ليلى",
      awaiting: true,
      recorded,
    }),
  );
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
      createElement(TransferReconcile, { sponsorshipId: ID }),
    ),
  );
}

describe("مطابقة تحويل الكافل: شخصان", () => {
  it("الأوّل يُسجّل، ولا يُقال له إنّ الكفالة ستبدأ بضغطته", () => {
    const html = show(null);
    expect(html).toContain(c.record);
    expect(html).toContain(c.two);
    expect(html).not.toContain(c.confirm);
  });

  it("الثاني يؤكّد فتبدأ، ولا يُملى عليه ما سجّله الأوّل", () => {
    const html = show("other");
    expect(html).toContain(c.confirm);
    expect(html).toContain(c.second);
    expect(html).not.toContain(`>${c.record}<`);
  });

  it("من سجّل لا تُعرض عليه حقولٌ تُرفض بعد أن يملأها", () => {
    const html = show("mine");
    expect(html).toContain(c.mine);
    expect(html).not.toMatch(/<input|<button/);
  });

  it("المتوقَّع بعملة ما يدفعه الكافل، وبهللاته", () => {
    expect(show(null)).toContain("187.50");
    expect(show(null)).toContain(c.amount("SAR"));
  });
});
