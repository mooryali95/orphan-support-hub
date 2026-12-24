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
      ends: true,
      view: "f00d",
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
  /** `null` بلا زرّ، وإلا فهل هو موقوف. */
  const off = (label: string) => {
    const button = html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${label}`))?.[0];
    return button === undefined ? null : /\sdisabled=""/.test(button);
  };
  return { html, off, refundOff: off("نرد المبلغ وننهي الكفالة") };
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

  it("ولا بابَ لـ«يُرسل» في سؤالٍ لم يُوعد فيه أحد بالرد", () => {
    const { html, off } = show();
    expect(html).not.toContain("data-charge-hold-again");
    expect(off("يُرسل إلى الطفل")).toBeNull();
    expect(off("ننتظر")).toBe(false);
  });

  describe("سؤالٌ أُعيد بعد أن قيل للكافل إن المبلغ يُرد إليه", () => {
    const again = { mine: false, recorded: false, send: true };

    it("يقول ما قيل له، وأمام مديرٍ آخر أن يُرسل أو يبقى محفوظاً أو يبقى الرد", () => {
      const { html, off, refundOff } = show({ again, ends: false });
      expect(html).toContain("data-charge-hold-again");
      expect(html).toContain("وصل الكافل سطر واحد: تغيّر القرار");
      expect(off("يُرسل إلى الطفل")).toBe(false);
      expect(off("لا يُرد الآن ويبقى محفوظًا")).toBe(false);
      // لا كفالة تنتهي هنا: يبقى ما قيل له، بلا زرٍّ يقول «وننهي الكفالة».
      expect(off("يبقى الرد كما قيل له")).toBe(false);
      expect(refundOff).toBeNull();
    });

    it("ومن وعد بالرد لا يغيّره، وله أن يُبقيه", () => {
      const { html, off } = show({ again: { ...again, mine: true }, ends: false });
      expect(html).toContain("يغيّر ذلك مدير آخر");
      expect(off("يُرسل إلى الطفل")).toBe(true);
      expect(off("لا يُرد الآن ويبقى محفوظًا")).toBe(true);
      expect(off("يبقى الرد كما قيل له")).toBe(false);
    });

    it("وما خرج من البنك يُحسم في بند الرد قبل أن يتغيّر شيء", () => {
      const { html, off } = show({ again: { ...again, recorded: true }, ends: false });
      expect(html).toContain("احسم ذلك أولًا في بند الرد");
      expect(off("يُرسل إلى الطفل")).toBe(true);
      expect(off("لا يُرد الآن ويبقى محفوظًا")).toBe(true);
    });

    it("وما لا يُرسل الآن لا يُعرض إرساله، ويُقال لماذا", () => {
      const { html, off } = show({ again: { ...again, send: false }, ends: false });
      expect(html).toContain("لا يُرسل هذا المبلغ الآن");
      expect(off("يُرسل إلى الطفل")).toBeNull();
      expect(off("لا يُرد الآن ويبقى محفوظًا")).toBe(false);
    });

    it("وإن كانت الكفالة ما زالت قائمة فالرد ينهيها، ويُقال ذلك", () => {
      const { off, refundOff } = show({ again, ends: true });
      expect(refundOff).toBe(false);
      expect(off("يبقى الرد كما قيل له")).toBeNull();
    });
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
