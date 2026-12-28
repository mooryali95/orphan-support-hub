/**
 * طلبٌ لم تبدأ به كفالة: حالٌ واحدة بجملةٍ واحدة على كلّ شاشةٍ يفتحها صاحبه، وزرّ الدفع لمن يُدفع له وحده.
 * وعلى صفحة الطفل يُقال قبل المبلغ من يحجزه الآن وإلى أين يذهب.
 *
 * تُرسم هنا الصفحات كاملةً لا أجزاؤها، في كلّ حالٍ وبالعربية والإنجليزية: قولان في صفحةٍ واحدة يخالف
 * أحدهما الآخر لا يظهران في جزءٍ وحده. ولا تقول صفحةٌ «لم يُخصم منك شيء» في أيّ حال: ربّما وصل المال بعدها.
 */
import { createElement, type ComponentType, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { Dialog } from "@/components/ui/dialog";
import type { ChildOffer } from "@/lib/child-offer.functions";
import type { LedgerMonth, SponsorshipLedger } from "@/lib/ledger.functions";
import { LocaleProvider, type Locale } from "@/lib/locale";
import { paymentReturnState } from "@/lib/payment-return";
import type { MyRequest, MySponsorship } from "@/lib/sponsorships.functions";

const nav = vi.hoisted(() => ({ search: {} as Record<string, unknown> }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to?: string }) =>
    createElement("a", { href: to }, children),
  useRouterState: () => "/try",
  useNavigate: () => () => undefined,
  useRouter: () => ({}),
  createFileRoute: () => (options: Record<string, unknown>) => ({
    ...options,
    useSearch: () => nav.search,
    useNavigate: () => () => undefined,
    useRouteContext: () => ({}),
    useParams: () => ({ orphanId: "11111111-1111-4111-8111-111111111111" }),
  }),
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
vi.mock("@/components/shell/DashboardShell", () => ({
  DashboardShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { SponsorActions } = await import("./SponsorActions");
const { SponsorToday } = await import("./SponsorToday");
const { ManageSponsorship } = await import("./ManageSponsorship");
const { SponsorshipChildPage } = await import("./SponsorshipChildPage");
const { SponsorshipReport } = await import("./SponsorshipReport");
const { AnnualStatement } = await import("./AnnualStatement");
const { TransferInstructions } = await import("./TransferInstructions");
const { CancelForm } = await import("./SponsorshipControls");
const { PaymentReturnView } = await import("@/components/payment/PaymentReturnView");
const { PendingPaymentBar } = await import("@/components/support/PendingPaymentBar");
const { OfferNote, offerNote } = await import("./ChildOffer");
const { Route } = await import("@/routes/_authenticated/dashboard");
const Impact = (Route as unknown as { component: ComponentType }).component;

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
const SAYS: Record<State, Record<"ar" | "en", RegExp>> = {
  may_pay: { ar: /محفوظٌ حتى/, en: /place is kept until/ },
  taken: { ar: /لم يبق لهذا الطلب مكانٌ/, en: /no place left with this child for this request/ },
  too_big: { ar: /60.*أكبر منه/s, en: /60.*your request is larger/s },
  review: { ar: /قيد التحقّق الآن/, en: /is being verified now/ },
  not_open: { ar: /لم يُفتح التحصيل/, en: /Payments are not open/ },
  recorded: { ar: /وصل تحويلك/, en: /Your transfer arrived/ },
  checking: { ar: /75[.,٫]50.*لا تدفع مرّةً أخرى/s, en: /75\.50.*do not pay again/s },
  returning: { ar: /سنرده إليك/, en: /We will return it to you/ },
  returned: { ar: /رُدّ إليك/, en: /was returned to you/ },
  ended: { ar: /أُغلق هذا الطلب/, en: /This request was closed/ },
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

/** السجلّ كما تعيده القاعدة: صفُّ دفعة الطلب «متعثّر» أو «معلّق» ولو وصل مالُه، والحالُ بجانبه. */
const month = (over: Partial<LedgerMonth>): LedgerMonth => ({
  month: "2026-12",
  upcoming: false,
  due: 100,
  paid: 0,
  payment_status: "failed",
  delivery_status: null,
  delivered_at: null,
  receipt: null,
  payments: [],
  ...over,
});
const ledger = (
  s: MySponsorship,
  months: LedgerMonth[],
  request: MyRequest | null,
): SponsorshipLedger => ({
  country_open: false,
  request,
  sponsorship: {
    id: ID,
    amount: 100,
    currency: "USD",
    status: s.status,
    type: s.type,
    started_at: s.started_at,
    next_charge_at: null,
    is_anonymous: false,
    message: null,
    message_status: "none",
    created_at: s.created_at,
  },
  orphan: { id: ID, code: "C-7", display_name: "سلمى", country: "Sudan", age_band: "6-9" },
  months,
  totals: {
    paid: months.reduce((a, m) => a + m.paid, 0),
    months_paid: months.filter((m) => m.paid > 0).length,
    months_delivered: 0,
  },
});

async function text(
  node: ReactNode,
  s?: MySponsorship,
  locale: Locale = "ar",
  more: (qc: QueryClient) => void = () => undefined,
) {
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  if (s) qc.setQueryData(["my-sponsorships"], { sponsorships: [s], error: null });
  qc.setQueryData(["payment-mode"], { online: true, onHold: false });
  more(qc);
  const { prelude } = await prerender(
    createElement(
      QueryClientProvider,
      { client: qc },
      createElement(LocaleProvider, { locale, children: node }),
    ),
  );
  const html = await new Response(prelude as unknown as ReadableStream).text();
  return html
    .replace(/<!--.*?-->/gs, "")
    .replace(/<(script|style|template)\b.*?<\/\1>/gs, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}
const PAY =
  /أكمل الدفع|ادفع الآن|حوّل مبلغ|Complete payment|Complete the payment|Pay now|Transfer .* to the platform/;
/** ما لا يُقال في أيّ حال: ربّما وصل المال، أو يصل بعد لحظة */
const NOTHING =
  /لم يُدفع شيء|لم يُخصم|لم نحصّل|لا شيء خُصم|[Nn]othing (was|has been|more was) (charged|paid)|(not|never) been charged/;
/** وما لا يُقال لمن لم تبدأ كفالته */
const BEGUN =
  /في كفالتك منذ|بدأ عطاؤك|تعذّر الدفع|تعذّرت دفعة|لم يكتمل دفع|Payment failed|This month's payment|In your care since|has begun/i;

/** كلّ صفحةٍ يفتحها صاحب الطلب، بالبيانات التي تعيدها القاعدة لهذه الحال. */
async function screensOf(state: State, locale: "ar" | "en", row: string) {
  const s = mine(state);
  // المالُ الذي عاد كان دفعةً مقيَّدة أو بنداً لم يُقيَّد: يُجرّب صفُّه «متعثّراً» و«مدفوعاً»
  const paid = row === "paid" ? 100 : 0;
  const months = [month({ payment_status: row as LedgerMonth["payment_status"], paid })];
  const l = ledger(s, months, REQUESTS[state]);
  const back = {
    state: paymentReturnState(
      { status: row, created_at: new Date().toISOString() },
      Date.now(),
      REQUESTS[state],
    ),
    childName: "سلمى",
    amount: 100,
    currency: "USD",
    reference: "ABCD1234",
    request: REQUESTS[state],
  };
  const fill = (qc: QueryClient) => {
    qc.setQueryData(["ledger", ID], { ok: true, ledger: l });
    qc.setQueryData(["payment-return", ID], back);
  };
  const page = (c: ComponentType<{ sponsorshipId: string }>) =>
    text(createElement(c, { sponsorshipId: ID }), s, locale, fill);
  nav.search = {};
  const impact = await text(createElement(Impact), s, locale, fill);
  nav.search = { payment: "cancelled" };
  const cameBack = await text(createElement(Impact), s, locale, fill);
  return {
    impact,
    cameBack,
    today: await text(createElement(SponsorToday), s, locale, fill),
    sponsorship: await page(SponsorshipChildPage),
    manage: await page(ManageSponsorship),
    transfer: await page(TransferInstructions),
    report: await page(SponsorshipReport),
    return: await text(
      createElement(PaymentReturnView, { sponsorshipId: ID, nextTo: "/dashboard" }),
      s,
      locale,
      fill,
    ),
  };
}

describe("طلبٌ لم يبدأ: الجملة نفسها أينما فتحه، وبلغته", () => {
  for (const locale of ["ar", "en"] as const)
    for (const state of Object.keys(REQUESTS) as State[]) {
      it(`${state} ${locale}`, async () => {
        const rows = ["returning", "returned"].includes(state) ? ["failed", "paid"] : ["failed"];
        for (const row of rows) {
          const screens = await screensOf(state, locale, row);
          for (const [name, t] of Object.entries(screens)) {
            const where = `${name} ${row}`;
            expect(t, where).toMatch(SAYS[state][locale]);
            expect(t, where).not.toMatch(NOTHING);
            expect(t, where).not.toMatch(BEGUN);
            // زرّ الدفع وخطوات التحويل لمن يُدفع له وحده
            if (state !== "may_pay") expect(t, where).not.toMatch(PAY);
          }
          if (state === "may_pay")
            for (const name of ["impact", "today", "sponsorship", "transfer", "return"] as const)
              expect(screens[name], name).toMatch(PAY);
        }
        const bar = await text(createElement(PendingPaymentBar), mine(state), locale);
        expect(PAY.test(bar)).toBe(state === "may_pay");
        if (CLOSED.includes(state)) return;
        const cancel = await text(
          createElement(Dialog, {
            open: true,
            children: createElement(CancelForm, {
              s: mine(state),
              name: "سلمى",
              card: false,
              onAlternative: () => undefined,
              onDone: async () => undefined,
            }),
          }),
          mine(state),
          locale,
        );
        expect(cancel).toMatch(locale === "ar" ? /يُلغى الطلب الآن/ : /request is cancelled now/);
        expect(cancel).not.toMatch(NOTHING);
      });
    }

  it("سجلّ التبرّعات لا يعدّ مالاً يعود عطاءً: لا فاتورةَ ولا اسم ولا مجموع", async () => {
    const paid = month({
      paid: 100,
      payment_status: "paid",
      payments: [
        {
          invoice_no: "INV-2026-000007",
          provider: "manual",
          provider_payment_id: null,
          amount: 100,
          currency: "USD",
          status: "paid",
          paid_at: "2026-12-20T00:00:00Z",
          receipt_url: null,
        },
      ],
    });
    for (const locale of ["ar", "en"] as const)
      for (const state of [...CLOSED, null]) {
        const s = mine(state ?? "ended");
        const l = ledger(s, [paid], state && REQUESTS[state]);
        const t = await text(
          createElement(AnnualStatement, { year: 2026, backTo: "/", yearHref: () => "/" }),
          s,
          locale,
          (qc) => qc.setQueryData(["ledger", ID], { ok: true, ledger: l }),
        );
        expect(/INV-2026-000007/.test(t), `${state} ${locale}`).toBe(state === null);
        expect(/سلمى/.test(t), `${state} ${locale}`).toBe(state === null);
      }
  });

  // قائمة الكفالات بجانب السجلّ قراءةٌ ثانية: قد لا تصل، وقد تسبقه أو يسبقها.
  it("صفحة الكفالة: الجملة والزرّ من حالٍ واحدة، ولو غابت القائمة أو كانت أقدم", async () => {
    for (const locale of ["ar", "en"] as const)
      for (const state of Object.keys(REQUESTS) as State[])
        for (const [name, list] of [
          ["غابت", undefined],
          ["أقدم", mine(state === "may_pay" ? "taken" : "may_pay")],
          ["بلا حال", { ...mine("may_pay"), request: undefined } as unknown as MySponsorship],
        ] as const) {
          const l = ledger(mine(state), [month({})], REQUESTS[state]);
          const t = await text(
            createElement(SponsorshipChildPage, { sponsorshipId: ID }),
            list,
            locale,
            (qc) => qc.setQueryData(["ledger", ID], { ok: true, ledger: l }),
          );
          expect(t, `${state} ${locale} ${name}`).toMatch(SAYS[state][locale]);
          expect(PAY.test(t), `${state} ${locale} ${name}`).toBe(state === "may_pay");
        }
  });

  it("وكفالةٌ جارية وصل لشهرٍ منها مالٌ لم يُقيَّد: شهرُها يقول ما وصل، لا «تعذّر الدفع»", async () => {
    const s = {
      ...mine("ended"),
      status: "active",
      started_at: "2026-11-20T00:00:00Z",
      request: undefined,
    } as unknown as MySponsorship;
    const says = {
      ar: { checking: /بغير عملة كفالتك ونراجعه/, returning: /سنرده إليك/, returned: /ورُدّ إليك/ },
      en: {
        checking: /different currency from your sponsorship/,
        returning: /We will return it to you/,
        returned: /was returned to you/,
      },
    };
    for (const locale of ["ar", "en"] as const)
      for (const state of ["checking", "returning", "returned"] as const) {
        const l = ledger(
          s,
          [
            month({ arrived: [{ state, amount: 100, currency: "USD" }] }),
            month({ month: "2026-11", paid: 100, payment_status: "paid" }),
          ],
          null,
        );
        const fill = (qc: QueryClient) => qc.setQueryData(["ledger", ID], { ok: true, ledger: l });
        nav.search = {};
        const screens = {
          impact: await text(createElement(Impact), s, locale, fill),
          sponsorship: await text(
            createElement(SponsorshipChildPage, { sponsorshipId: ID }),
            s,
            locale,
            fill,
          ),
          report: await text(
            createElement(SponsorshipReport, { sponsorshipId: ID }),
            s,
            locale,
            fill,
          ),
        };
        for (const [name, t] of Object.entries(screens)) {
          expect(t, `${name} ${state}`).toMatch(says[locale][state]);
          expect(t, `${name} ${state}`).not.toMatch(NOTHING);
          expect(t, `${name} ${state}`).not.toMatch(
            /تعذّر الدفع|تعذّرت دفعة|لم يكتمل دفع|Payment failed|did not go through/,
          );
        }
      }
  });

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

  it("وبقيّةٌ لا تُدفع (93 دُفع منها 92.59) لا تُعرض حاجةً: اكتمل، بالصفحة كلّها", async () => {
    const { Route: Child } = await import("@/routes/orphans.$orphanId");
    const child = (Child as unknown as { component: ComponentType }).component;
    const orphan = {
      id: ID,
      code: "C-7",
      display_name: "سلمى",
      monthly_need: 93,
      funded_monthly: 92.59,
      currency: "EUR",
      status: "fully_sponsored",
      country: "Senegal",
      needs: [],
    };
    const page = (o: ChildOffer, locale: Locale) =>
      text(createElement(child), undefined, locale, (qc) => {
        qc.setQueryData(["orphan", ID], { orphan, failed: false });
        qc.setQueryData(["child-offer", ID, undefined], o);
      });
    const full = offer({ need: 93, currency: "EUR", room: 0, state: "full", guest: false });
    expect(await page(full, "ar")).toMatch(/اكتملت تغطية الاحتياج الشهري/);
    expect(await page(full, "en")).toMatch(/fully covered/);
    for (const l of ["ar", "en"] as const)
      expect(await page(full, l)).not.toMatch(/والمتبقي|still needed/);
  });
});
