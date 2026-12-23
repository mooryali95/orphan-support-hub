import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement as h, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { LedgerMonth, LedgerPayment, SponsorshipLedger } from "@/lib/ledger.functions";
import { riyadhToday } from "@/lib/format";
import { LocaleProvider, type Locale } from "@/lib/locale";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => h("a", null, children),
}));
vi.mock("@/lib/data-port", async (load) => ({
  ...(await load<Record<string, unknown>>()),
  useDataFn: (_key: string, fn: unknown) => fn,
}));

const { SponsorshipJourney } = await import("./SponsorshipJourney");
const { SponsorshipReport } = await import("./SponsorshipReport");

const ID = "11111111-1111-4111-8111-111111111111";
const now = new Date();
const MONTH = riyadhToday(now).slice(0, 7);
const payment: LedgerPayment = {
  invoice_no: "INV-2026-000777",
  provider: "creem",
  provider_payment_id: null,
  amount: 45,
  currency: "USD",
  status: "paid",
  paid_at: `${MONTH}-01T09:00:00Z`,
  receipt_url: null,
  transfer: "delivered",
  sent_on: `${MONTH}-02`,
  delivered_on: `${MONTH}-05`,
  handed_amount: 43.5,
  handed_currency: "USD",
};
/** شهرٌ دُفع فيه 45 ووصل الأسرةَ 43.50، كما يعيده `month_payments` في دولةٍ مفتوحة. */
const month = (over: Partial<LedgerMonth> = {}, payments = [payment]): LedgerMonth => ({
  month: MONTH,
  upcoming: false,
  due: 45,
  paid: 45,
  payment_status: "paid",
  delivery_status: "delivered",
  delivered_at: `${MONTH}-05T00:00:00Z`,
  receipt: "ABCD-EF01-2345",
  payments,
  ...over,
});
const ledger = (m: LedgerMonth): SponsorshipLedger => ({
  sponsorship: {
    id: ID,
    amount: 45,
    currency: "USD",
    status: "active",
    type: "monthly",
    started_at: `${MONTH}-01T09:00:00Z`,
    next_charge_at: null,
    is_anonymous: false,
    message: null,
    message_status: "none",
    created_at: `${MONTH}-01T09:00:00Z`,
  },
  orphan: { id: "o", code: "C-7", display_name: "Amina", country: "LK", age_band: "6-9" },
  months: [m],
  totals: { paid: 45, months_paid: 1, months_delivered: 1 },
});

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u2066-\u2069\u200e\u200f\u061c]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ");
const draw = (locale: Locale, node: ReactElement, m: LedgerMonth) => {
  const client = new QueryClient();
  client.setQueryData(["ledger", ID], { ok: true, ledger: ledger(m) });
  return renderToStaticMarkup(
    h(QueryClientProvider, { client }, h(LocaleProvider, { locale, children: node })),
  );
};
/** سطرُ الشهر المطويّ في الرحلة: ما يُقرأ بجوار «وصل». */
const line = (locale: Locale, m: LedgerMonth) => {
  const html = draw(locale, h(SponsorshipJourney, { ledger: ledger(m), now }), m);
  return words(html.match(/<button[^>]*aria-expanded[\s\S]*?<\/button>/)![0]);
};
const HANDED = { ar: /سُلّم للأسرة [^·]*43\.50/, en: /\$43\.50 handed to the family/ } as const;

describe.each(["ar", "en"] as const)("بجوار «وصل» ما سُلّم للأسرة لا ما دُفع (%s)", (locale) => {
  it("رحلة الكفالة: المبلغ المُسلَّم، ولا يُقرأ المدفوع مكانه", () => {
    const out = line(locale, month());
    expect(out).toMatch(HANDED[locale]);
    expect(out).not.toContain("45");
  });

  it("دفعتان في الشهر تُجمعان بعملتهما، وعملتان لا تُجمعان", () => {
    const two = [payment, { ...payment, invoice_no: "INV-2", handed_amount: 0.1 }];
    expect(line(locale, month({ paid: 90 }, two))).toMatch(/43\.60/);
    const mixed = [payment, { ...payment, handed_amount: 10, handed_currency: "EUR" }];
    expect(line(locale, month({ paid: 90 }, mixed))).toMatch(/43\.50.* \+ .*10\.00/);
  });

  it("ما رُدّ من الدفعة يبقى مقولاً بجوار ما سُلّم", () => {
    const m = month({ net: 40, refunded_amount: 5 });
    expect(line(locale, m)).toMatch(HANDED[locale]);
    expect(line(locale, m)).toMatch(/5\.00/);
  });

  it("قبل الوصول، أو حيث لا تقول القاعدة ما سُلّم: المدفوع كما كان", () => {
    const closed = { ...payment, transfer: "none" as const, handed_amount: null };
    for (const m of [
      month({ delivery_status: "transferred", delivered_at: null }),
      month({ delivery_status: null, delivered_at: null }, [{ ...closed, handed_currency: null }]),
      month({}, [{ ...closed, handed_currency: null }]),
    ]) {
      const out = line(locale, m);
      expect(out).toMatch(/45/);
      expect(out).not.toMatch(/سُلّم للأسرة|handed to the family/);
    }
  });

  it("التقرير السنوي يقولها في خانة الحال، والمدفوع في عموده", () => {
    const node = h(SponsorshipReport, { sponsorshipId: ID });
    expect(words(draw(locale, node, month()))).toMatch(HANDED[locale]);
    const before = month({ delivery_status: null, delivered_at: null });
    expect(words(draw(locale, node, before))).not.toMatch(/سُلّم للأسرة|handed to the family/);
  });
});
