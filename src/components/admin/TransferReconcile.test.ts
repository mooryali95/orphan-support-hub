import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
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
function page(recorded: "mine" | "other" | null, more: Record<string, unknown> = {}) {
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
      status: "pending_payment",
      ...more,
    }),
  );
  return createElement(
    QueryClientProvider,
    { client },
    createElement(TransferReconcile, { sponsorshipId: ID }),
  );
}
const show = (recorded: "mine" | "other" | null) => renderToStaticMarkup(page(recorded));
/** الصفحة بعد أن وصل ما يُحمَّل عند الطلب */
async function whole(recorded: "mine" | "other" | null, more?: Record<string, unknown>) {
  const { prelude } = await prerender(page(recorded, more));
  return new Response(prelude as unknown as ReadableStream).text();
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

  it("سبقه غيره إلى الطفل: لا يُقال لأحدٍ إنّ الكفالة تبدأ، بل يُردّ إلى صاحبه", async () => {
    const back = { goes_back: true };
    expect(await whole(null, back)).toContain(c.back2);
    const second = await whole("other", back);
    expect(second).toContain(c.secondBack);
    expect(second).toContain(c.confirmBack);
    const mine = await whole("mine", back);
    expect(mine).toContain(c.mineBack);
    for (const html of [second, mine]) {
      expect(html).not.toContain(c.confirm);
      expect(html).not.toContain("بدأت الكفالة");
      expect(html).not.toContain("تبدأ الكفالة");
    }
    expect(second).not.toContain(c.back2);
  });

  it("غيره عند الطفل الآن: يقرأ كلٌّ ما تفعله خطوتُه قبل أن يضغط", async () => {
    const other = { other_now: true };
    expect(await whole(null, other)).toContain(c.other);
    const second = await whole("other", other);
    expect(second).toContain(c.otherStarts);
    expect(second).toContain(c.confirm);
    // وما يعود لا يُقال إنه يبدأ
    expect(await whole("other", { ...other, goes_back: true })).not.toContain(c.otherStarts);
  });

  it("ما سُجّل على غير صاحبه يُسحب، ولمن سجّله أيضاً. وما لم يصل منه شيء يُغلق طلبه", async () => {
    for (const who of ["mine", "other"] as const) {
      const html = await whole(who);
      expect(html).toContain(c.withdraw);
      expect(html).not.toContain(c.end);
    }
    const none = await whole(null);
    expect(none).toContain(c.end);
    expect(none).not.toContain(c.withdraw);
    // أُغلق من قبل: لا يُغلق ثانية، وما يصل منه يُسجَّل
    const ended = await whole(null, { status: "cancelled", goes_back: true });
    expect(ended).not.toContain(c.end);
    expect(ended).toContain(c.record);
  });

  it("المتوقَّع بعملة ما يدفعه الكافل، وبهللاته", () => {
    expect(show(null)).toContain("187.50");
    expect(show(null)).toContain(c.amount("SAR"));
  });
});
