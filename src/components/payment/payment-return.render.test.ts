/**
 * صفحة العودة من الدفع لمن بدأت كفالته ثم انتهت: صفُّ دفعته أغلقناه نحن، والمال قد يصل بعده. تُنادى دالّة الخادم نفسها
 * بما تعيده القاعدة في كلّ حال (SL-1 في `silence-verification.sql`)، ثم تُرسم الشاشة بجوابها.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/locale";
import type { PaymentReturn } from "@/lib/payment-return";

const ID = "11111111-1111-4111-8111-111111111111";
const db = vi.hoisted(() => ({
  row: {} as Record<string, unknown>,
  refused: { data: [] as unknown, error: null as { message: string } | null },
}));
/** قراءةُ صفٍّ واحد مهما كانت شروطها. */
const table = (row: () => unknown) => {
  const q: Record<string, unknown> = { maybeSingle: async () => ({ data: row(), error: null }) };
  for (const k of ["select", "eq", "order", "limit"]) q[k] = () => q;
  return q;
};
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => table(() => db.row),
    rpc: async (fn: string) => (fn === "refused_money" ? db.refused : { data: [], error: null }),
  },
}));
vi.mock("@/integrations/supabase/types.extra", () => ({ withPayments: (c: unknown) => c }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children?: ReactNode }) => createElement("a", null, children),
}));
vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, validator: () => chain, handler: (fn: unknown) => fn };
  const either = {
    server: () => ({ client: () => () => "ar" }),
    client: () => ({ server: () => () => "ar" }),
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createServerFn: () => chain,
    createIsomorphicFn: () => either,
  };
});

const { getMyPaymentReturn } = await import("@/lib/payment-return.functions");
const { PaymentReturnView } = await import("./PaymentReturnView");

const read = (failure_reason: string | null, refused: unknown[] = []) => {
  db.row = {
    id: ID,
    status: failure_reason ? "failed" : "pending",
    failure_reason,
    created_at: new Date().toISOString(),
    amount: 50,
    currency: "USD",
  };
  db.refused = { data: refused, error: null };
  const supabase = {
    from: () => table(() => ({ id: ID, orphans: { display_name: "سلمى" } })),
    rpc: async () => ({ data: [], error: null }),
  };
  return (getMyPaymentReturn as unknown as (o: unknown) => Promise<PaymentReturn>)({
    data: { sponsorshipId: ID },
    context: { supabase, userId: "u1" },
  });
};
const money = (state: string, amount = 50) => ({
  month: "2026-12",
  state,
  amount,
  currency: "USD",
});

async function shown(back: PaymentReturn, locale: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(["payment-return", ID], back);
  const { prelude } = await prerender(
    createElement(
      LocaleProvider,
      { locale, children: null },
      createElement(
        QueryClientProvider,
        { client },
        createElement(PaymentReturnView, { sponsorshipId: ID, nextTo: "/dashboard" }),
      ),
    ),
  );
  return (await new Response(prelude).text())
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ");
}

/** ما كان يُقال لمن خُصم منه: لم تتمّ، وأكمل الدفع. وما لا يصحّ لمن بدأت كفالته. */
const UNTRUE = /لم تتمّ|أكمل الدفع|ولم تبدأ|did not go through|Complete payment|did not start/;

describe("العودة إلى صفحةٍ أغلقناها بعد أن انتهت الكفالة", () => {
  it("لم يُخصم منه شيء: انتهت الجلسة، ولا يُقال إن بطاقته رُفضت", async () => {
    const back = await read("sponsorship_cancelled");
    expect(back.state).toBe("expired");
    expect(await shown(back, "ar")).toMatch(/انتهت جلسة الدفع/);
    expect(await shown(back, "ar")).not.toMatch(UNTRUE);
    expect(await shown(back, "en")).not.toMatch(UNTRUE);
  });

  for (const reason of ["sponsorship_cancelled", "checkout_expired", "amount_changed"])
    it(`خُصم منه بعدها (${reason}): وصل ماله وسيُردّ إليه، بمبلغه`, async () => {
      const back = await read(reason, [money("returned", 20), money("returning")]);
      expect(back.state).toBe("arrived");
      const ar = await shown(back, "ar");
      expect(ar).toMatch(/وصل مبلغك بعد أن انتهت الكفالة/);
      expect(ar).toMatch(/سنردّ إليك [^،]*50[^،]*، ولا شيء مطلوب منك/);
      expect(ar).not.toMatch(UNTRUE);
      const en = await shown(back, "en");
      expect(en).toMatch(/arrived after the sponsorship ended/);
      expect(en).toMatch(/We will return [^,]*50[^,]* to you, and nothing is needed from you/);
      expect(en).not.toMatch(UNTRUE);
    });

  it("وصفحةٌ لم تُغلق بعد لا تقول «قيد التأكيد» ومالُها عندنا يُردّ", async () => {
    expect((await read(null)).state).toBe("pending");
    const back = await read(null, [money("returning")]);
    expect(await shown(back, "ar")).toMatch(/وصل مبلغك بعد أن انتهت الكفالة/);
    expect(await shown(back, "ar")).not.toMatch(/قيد التأكيد|لم يصلنا/);
  });

  for (const reason of [null, "checkout_expired", "sponsorship_cancelled"])
    it(`وصل بغير عملة كفالته (${reason ?? "معلّقة"}): نراجعه، ولا يُطلب منه أن يدفع`, async () => {
      const back = await read(reason, [
        money("returning", 20),
        { ...money("checking"), currency: "EUR" },
      ]);
      expect(back.state).toBe("arrived");
      const ar = await shown(back, "ar");
      expect(ar).toMatch(/وصل مبلغك ونراجعه/);
      expect(ar).toMatch(/50[^.]* بغير عملة كفالتك ونراجعه، فلا تدفع مرّةً أخرى/);
      expect(ar).not.toMatch(/انتهت الكفالة|قيد التأكيد|فسيظهر هنا/);
      const en = await shown(back, "en");
      expect(en).toMatch(/Your payment arrived and we are reviewing it/);
      expect(en).toMatch(/50[^.]* in a different currency from your sponsorship[^.]*do not pay/);
      expect(en).not.toMatch(/ended|being confirmed|will show here/);
    });

  it("ورُدّ إليه: يُقال ذلك", async () => {
    const back = await read("sponsorship_cancelled", [money("returned")]);
    expect(await shown(back, "ar")).toMatch(/رُدّ إليك [^.]*50/);
    expect(await shown(back, "en")).toMatch(/50[^.]* was returned to you/);
  });

  it("وما تعذّرت قراءته لا يُخمَّن، والبطاقة المرفوضة تبقى مرفوضة", async () => {
    expect((await read("declined")).state).toBe("failed");
    const asked = read("sponsorship_cancelled");
    db.refused = { data: null, error: { message: "timeout" } };
    await expect(asked).rejects.toThrow("refused_money");
  });
});
