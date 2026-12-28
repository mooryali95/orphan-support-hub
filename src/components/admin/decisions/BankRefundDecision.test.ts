import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { BankRefund } from "@/lib/charge-hold.functions";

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

const { BANK_REFUND_COPY, BankRefundDecision, confirmedLine } =
  await import("./BankRefundDecision");

const ID = "11111111-1111-4111-8111-111111111111";
const written = {
  id: "22222222-2222-4222-8222-222222222222",
  amount: 30,
  returned_on: "2026-12-20",
  reference: "BK-9",
  note: "خرج من الحساب",
  mine: false,
};

function show(over: Partial<BankRefund> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["bank-refund", ID], {
    ok: true,
    data: {
      amount: 45.5,
      currency: "USD",
      paid_reference: "PAY-1",
      paid_on: "2026-12-01",
      recorded: null,
      ...over,
    },
  });
  return renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
      createElement(BankRefundDecision, { issueId: ID, onDone: () => {} }),
    ),
  ).replace(/[\u2066-\u2069]/g, "");
}

describe("ردٌّ بتحويلٍ بنكي", () => {
  it("من يسجّل يرى المطلوب ويكتب ما خرج بنفسه: الحقل فارغ لا يُملأ عنه", () => {
    const html = show();
    expect(html).toContain("المبلغ الذي خرج من البنك (USD)");
    expect(html).toMatch(/المطلوب رده الآن [^.]*45\.50/);
    expect(html).toMatch(/<input[^>]*id="bank-refund-amount"[^>]*value=""/);
  });

  it("ومن يؤكّد يرى المبلغ المسجّل، وبجانبه المطلوب الآن حين يختلفان", () => {
    const html = show({ recorded: written });
    expect(html).toMatch(/سُجّل أن [^.]*30[^.]*خرج إلى الكافل/);
    expect(html).toContain("data-bank-refund-due");
    expect(html).toMatch(/المطلوب رده الآن [^،]*45\.50/);
  });

  it("والتأكيد لا يقول إن البند أُغلق وقد بقي منه ما يُرد", () => {
    const money = (n: number) => `${n} USD`;
    for (const lang of ["ar", "en"] as const) {
      const c = BANK_REFUND_COPY[lang];
      const part = confirmedLine(c, 150, 100, money);
      expect(part).toContain("50 USD");
      expect(part).not.toMatch(/أُغلق|closed/);
      expect(confirmedLine(c, 150, 150, money)).toMatch(/أُغلق|closed/);
    }
  });

  it("ما دُفع لدى مزوّدٍ يُردّ من لوحته أوّلاً، والبنك بضغطةٍ تقول إن المزوّد لا يردّه", () => {
    const html = show({ by_provider: true });
    expect(html).toContain("من لوحة مزوّد الدفع. يُغلق البند وحده");
    expect(html).toContain("المزوّد لا يردّه: سجّل تحويلًا بنكيًا");
    expect(html).toContain("يخرج المبلغ مرتين");
    expect(html).not.toContain("<form");
    // وما سُجّل خروجه يُؤكَّد، أيّاً كان بابُه الأوّل.
    const written_ = show({ by_provider: true, amount: 30, recorded: written });
    expect(written_).toContain("أؤكّد أنه خرج");
    expect(written_).not.toContain("سجّل تحويلًا بنكيًا");
  });

  it("تحويلٌ واحد لدفعاتٍ معاً: من يؤكّد يرى مبلغه كلَّه كما في كشف الحساب", () => {
    const html = show({ amount: 30, recorded: { ...written, payments: 2, total: 80 } });
    expect(html).toMatch(/بهذا المرجع دفعتان، ومبلغ التحويل كله في كشف الحساب [^.]*80/);
    expect(show({ amount: 30, recorded: written })).not.toContain("data-bank-refund-whole");
  });

  it("وما لم يعد مطلوباً وقد خرج لا يُقال عنه إن صفراً مطلوب", () => {
    const html = show({ amount: 0, recorded: written });
    expect(html).toContain("لم يعد هذا المبلغ مطلوبًا");
    expect(html).not.toContain("المطلوب رده الآن");
  });

  it("ولا نقطتان بعد عملةٍ تنتهي بنقطة", () => {
    const sar = show({ currency: "SAR", recorded: null });
    const both = show({ currency: "SAR", recorded: written });
    for (const html of [sar, both]) expect(html.replace(/<[^>]*>/g, " ")).not.toMatch(/\.\s*\./);
  });

  it("وحين يتّفقان لا يُقال رقمان", () => {
    const html = show({ amount: 30, recorded: written });
    expect(html).not.toContain("data-bank-refund-due");
    expect(html.match(/\$\s?30|30\s?\$/g)).toHaveLength(1);
  });
});
