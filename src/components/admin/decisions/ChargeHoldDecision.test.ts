import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { ChargeHold } from "@/lib/charge-hold.functions";

vi.mock("@tanstack/react-router", () => ({
  Link: (p: { children: ReactNode; search?: { tab?: string }; hash?: string }) =>
    createElement("a", { "data-tab": p.search?.tab, "data-hash": p.hash }, p.children),
}));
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

const { ChargeHoldDecision } = await import("./ChargeHoldDecision");

const { heldCountry } = await import("@/lib/transfers");

const ID = "11111111-1111-4111-8111-111111111111";
const month = { month: "2026-12", amount: 50, currency: "USD", in_open_batch: false };
const moved = { month: "2026-09", amount: 40, currency: "USD" };

function show(over: Partial<ChargeHold> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["charge-hold", ID], {
    ok: true,
    data: {
      cause: "held",
      country: "SN",
      since: "2026-11-01",
      payments: [month],
      undecided: [],
      officer_decides: false,
      ...over,
    },
  });
  const html = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client },
      createElement(ChargeHoldDecision, { issueId: ID, onDone: () => {} }),
    ),
  );
  const refund = html.match(/<button[^>]*>(?:(?!<\/button>).)*نرد المبلغ وننهي الكفالة/)![0];
  return { html, refundOff: /\sdisabled=""/.test(refund) };
}

describe("قرار كفالةٍ لم يُرسل مالها", () => {
  it("ما دُفع قبل انتقال الطفل يُعرض وحده، ولا يُضغط الرد قبل أن يُقال أسُوّي أم لا", () => {
    const { html, refundOff } = show({ undecided: [moved] });
    expect(html).toContain("data-charge-hold-undecided");
    expect(html).toMatch(/40/);
    expect(html).toContain('data-tab="transfers"');
    // الرابط يصل إلى قسم «المحجوز» في دولة الطفل، لا إلى أوّل الصفحة وأوّل دولة.
    expect(heldCountry(html.match(/data-hash="([^"]*)"/)![1]!)).toBe("SN");
    expect(html).toContain("لا رد قبل أن يُقال عمّا دُفع قبل انتقال الطفل");
    expect(refundOff).toBe(true);
  });

  it("المبلغ بسنتاته: ما يُردّ لا يُقرَّب", () => {
    expect(show({ payments: [{ ...month, amount: 45.55 }] }).html).toContain("45.55");
  });

  it("ولو لم يبقَ غيره لا يُقال «لا دفعة تنتظر»", () => {
    const { html, refundOff } = show({ payments: [], undecided: [moved] });
    expect(html).not.toContain("لا دفعة تنتظر");
    expect(refundOff).toBe(true);
  });

  it("وإن لم يكن منه شيء فالقراران كلاهما أمام المدير", () => {
    const { html, refundOff } = show();
    expect(html).not.toContain("data-charge-hold-undecided");
    expect(refundOff).toBe(false);
  });

  it("وطفلٌ مجمّد للمراجعة: الرد لمسؤول الحماية وللمدير أن ينتظر، بلا قولٍ إنّها حماية", () => {
    const { html, refundOff } = show({ officer_decides: true });
    expect(refundOff).toBe(true);
    expect(html).toContain("فرد المبلغ وإنهاء الكفالة لمسؤول الحماية. ولك أن تنتظر.");
    expect(html).toContain("ملفّ هذا الطفل قيد المراجعة");
    expect(html).not.toMatch(/بلاغ/);
    const wait = html.match(/<button[^>]*>(?=ننتظر)/)![0];
    expect(wait).not.toMatch(/\sdisabled=""/);
  });

  it("وما في تحويلٍ مفتوح يمنع الرد بسببه هو", () => {
    const { html, refundOff } = show({ payments: [{ ...month, in_open_batch: true }] });
    expect(html).toContain("بعض هذا المبلغ في تحويل مفتوح");
    expect(refundOff).toBe(true);
  });
});
