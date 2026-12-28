/**
 * طلبٌ لم تبدأ به كفالة: حالٌ واحدة بجملةٍ واحدة على كلّ شاشةٍ يفتحها صاحبه، وزرّ الدفع لمن يُدفع له وحده.
 * وعلى صفحة الطفل يُقال قبل المبلغ من يحجزه الآن وإلى أين يذهب.
 */
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { ChildOffer } from "@/lib/child-offer.functions";
import type { MyRequest, MySponsorship } from "@/lib/sponsorships.functions";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to?: string }) =>
    createElement("a", { href: to }, children),
  useRouterState: () => "/try",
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
vi.mock("@/components/profile/OrphanProfilePanel", () => ({ OrphanProfilePanel: () => null }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { SponsorActions } = await import("./SponsorActions");
const { ManageSponsorship } = await import("./ManageSponsorship");
const { TransferInstructions } = await import("./TransferInstructions");
const { MyChildrenNow } = await import("@/components/impact/MyChildrenNow");
const { PendingPaymentBar } = await import("@/components/support/PendingPaymentBar");
const { OfferNote, offerNote } = await import("./ChildOffer");

const ID = "11111111-1111-4111-8111-111111111111";
type State = MyRequest["state"];
const REQUESTS: Record<State, MyRequest> = {
  may_pay: { id: ID, state: "may_pay", held_until: "2026-12-30T09:00:00Z" },
  taken: { id: ID, state: "taken" },
  too_big: { id: ID, state: "too_big", room: 60, need_currency: "USD" },
  review: { id: ID, state: "review" },
  not_open: { id: ID, state: "not_open" },
  recorded: { id: ID, state: "recorded" },
  checking: { id: ID, state: "checking", amount: 75.5, currency: "EUR" },
  returning: { id: ID, state: "returning", amount: 100, currency: "USD" },
  returned: { id: ID, state: "returned", amount: 100, currency: "USD" },
  ended: { id: ID, state: "ended" },
};
const CLOSED: State[] = ["returning", "returned", "ended"];
const SAYS: Record<State, RegExp> = {
  may_pay: /محفوظٌ حتى/,
  taken: /سبقك كافلٌ/,
  too_big: /60(?!.*سبقك)/s,
  review: /قيد التحقّق/,
  not_open: /لم يُفتح التحصيل/,
  recorded: /وصل تحويلك/,
  checking: /75[.,٫]50.*لا تدفع مرّةً أخرى/s,
  returning: /سنرده إليك/,
  returned: /رُدّ إليك/,
  ended: /أُغلق هذا الطلب/,
};

const mine = (state: State): MySponsorship =>
  ({
    id: ID,
    amount: 100,
    currency: "USD",
    type: "monthly",
    status: CLOSED.includes(state) ? "cancelled" : "pending_payment",
    created_at: "2026-12-20T00:00:00Z",
    started_at: null,
    paused_until: null,
    cancel_effective_at: null,
    provider_subscription_id: null,
    orphan: { id: ID, display_name: "سلمى", code: "C-7", monthly_need: 100, funded_monthly: 0 },
    request: REQUESTS[state],
  }) as MySponsorship;

async function text(node: ReactNode, s?: MySponsorship) {
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  if (s) qc.setQueryData(["my-sponsorships"], { sponsorships: [s], error: null });
  qc.setQueryData(["payment-mode"], { online: true, onHold: false });
  const { prelude } = await prerender(createElement(QueryClientProvider, { client: qc }, node));
  const html = await new Response(prelude as unknown as ReadableStream).text();
  return html
    .replace(/<!--.*?-->/gs, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}
const PAY = /أكمل الدفع|ادفع الآن|حوّل مبلغ/;

describe("طلبٌ لم يبدأ: الجملة نفسها أينما فتحه", () => {
  for (const state of Object.keys(REQUESTS) as State[]) {
    it(state, async () => {
      const s = mine(state);
      const list = createElement(CLOSED.includes(state) ? MyChildrenNow : SponsorActions, {
        list: [s],
      });
      const screens = {
        impact: await text(list, s),
        manage: await text(createElement(ManageSponsorship, { sponsorshipId: ID }), s),
        transfer: await text(createElement(TransferInstructions, { sponsorshipId: ID }), s),
      };
      for (const [name, t] of Object.entries(screens)) {
        expect(t, name).toMatch(SAYS[state]);
        // وصل منه مال: لا يقرأ في مكانٍ «لم يُدفع شيء» ولا «لم يُخصم منك شيء»
        if (["recorded", "checking", "returning", "returned"].includes(state))
          expect(t, name).not.toMatch(/لم يُدفع شيء|لم يُخصم منك شيء/);
        // زرّ الدفع وخطوات التحويل لمن يُدفع له وحده
        if (state !== "may_pay") expect(t, name).not.toMatch(PAY);
      }
      if (state === "may_pay") {
        expect(screens.impact).toMatch(PAY);
        expect(screens.transfer).toMatch(PAY);
      }
      const bar = await text(createElement(PendingPaymentBar), s);
      expect(PAY.test(bar)).toBe(state === "may_pay");
    });
  }

  it("ما لا إجراء فيه بيده لا يُعدّ عليه في «يحتاج إجراءك»", async () => {
    for (const state of ["review", "not_open", "recorded", "checking"] as const)
      expect(await text(createElement(SponsorActions, { list: [mine(state)] }))).not.toContain(
        "يحتاج إجراءك",
      );
    for (const state of ["may_pay", "taken", "too_big"] as const)
      expect(await text(createElement(SponsorActions, { list: [mine(state)] }))).toContain(
        "يحتاج إجراءك",
      );
  });

  it("من سبقه غيره يجد طريقه، ومن أعلن تحويلاً يُقال له ما يصير إليه", async () => {
    const s = mine("taken");
    expect(await text(createElement(SponsorActions, { list: [s] }))).toContain(
      "شاهد الأطفال المنتظرين",
    );
    s.request = { ...REQUESTS.taken, announced: true };
    expect(await text(createElement(TransferInstructions, { sponsorshipId: ID }), s)).toContain(
      "وإن كنت حوّلت فسنردّ إليك ما يصل",
    );
  });
});

describe("صفحة الطفل قبل المبلغ", () => {
  const offer = (over: Partial<ChildOffer>): ChildOffer => ({
    need: 100,
    currency: "USD",
    room: 100,
    state: "open",
    guest: true,
    mine: null,
    gave_once: false,
    ...over,
  });

  it("تقول أهمّ ما على الطفل لهذا القارئ، ولا شيء حين لا شيء", () => {
    expect(offerNote(undefined, true, true)).toBeNull();
    expect(offerNote(offer({}), false, true)).toBeNull();
    const held = offer({ room: 0, state: "reserved", guest: false });
    expect(offerNote(held, true, true)).toBe("reserved");
    expect(offerNote(held, false, true)).toBe("reserved");
    // العطاء لمرّةٍ واحدة لا يأخذ مكان أحد
    expect(offerNote(held, true, false)).toBeNull();
    expect(offerNote(offer({ mine: { id: ID, state: "request" } }), true, true)).toBe("request");
    expect(offerNote(offer({ gave_once: true }), true, true)).toBe("gave_once");
    // ما بقي من طفلٍ مكفولٍ بعضُه يُكمله صاحب حساب، لا ضيف
    const part = offer({ room: 40, state: "part", guest: false });
    expect(offerNote(part, false, true)).toBe("account");
    expect(offerNote(part, true, true)).toBeNull();
    expect(offerNote(offer({ room: 0, state: "full", guest: false }), false, true)).toBe("full");
  });

  it("والمحجوز يُسمّى محجوزاً ومعه الطريق إلى غيره، باللغتين", async () => {
    const ar = await text(createElement(OfferNote, { kind: "reserved" }));
    expect(ar).toMatch(/محجوزٌ الآن.*شاهد الأطفال المنتظرين/s);
    expect(ar).not.toMatch(/قيد التحقّق|مراجعة/);
    expect(await text(createElement(OfferNote, { kind: "gave_once" }))).toMatch(/كلّ شهر/);
  });
});
