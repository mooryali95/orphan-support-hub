import { createElement as h, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { LedgerMonth, PaymentLookup, SponsorshipLedger } from "@/lib/ledger.functions";
import { formatDate } from "@/lib/format";
import { LocaleProvider, type Locale } from "@/lib/locale";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => h("a", null, children),
  useNavigate: () => () => {},
}));
vi.mock("@/lib/data-port", async (load) => ({
  ...(await load<Record<string, unknown>>()),
  useDataFn: (_key: string, fn: unknown) => fn,
}));

const { SponsorshipJourney } = await import("./SponsorshipJourney");
const { LookupResult } = await import("./PaymentLookup");
const { EvidenceLedger } = await import("@/components/impact/EvidenceLedger");
const { evidenceFromLedger } = await import("@/lib/impact-evidence");

/** شهرٌ دُفع فيه 45 ورُدّ منه 5.05، كما يعيده `sponsorship_ledger`. */
const month: LedgerMonth = {
  month: "2026-11",
  upcoming: false,
  due: 45,
  paid: 45,
  refunded_amount: 5.05,
  net: 39.95,
  payment_status: "paid",
  delivery_status: null,
  delivered_at: null,
  receipt: "ABCD-EF01-2345",
  payments: [
    {
      invoice_no: "INV-2026-000777",
      provider: "creem",
      provider_payment_id: null,
      amount: 45,
      refunded_amount: 5.05,
      currency: "USD",
      status: "paid",
      paid_at: "2026-11-05T09:00:00Z",
      receipt_url: null,
    },
  ],
};
const whole: LedgerMonth = {
  ...month,
  refunded_amount: 0,
  net: 45,
  payments: [{ ...month.payments![0]!, refunded_amount: 0 }],
};
const back: LedgerMonth = {
  ...month,
  paid: 0,
  refunded_amount: 45,
  net: 0,
  payment_status: "refunded",
  receipt: null,
  payments: [{ ...month.payments![0]!, status: "refunded", refunded_amount: 45 }],
};
const ledger = (m: LedgerMonth): SponsorshipLedger => ({
  sponsorship: {
    id: "11111111-1111-4111-8111-111111111111",
    amount: 45,
    currency: "USD",
    status: "active",
    type: "monthly",
    started_at: "2026-11-05T09:00:00Z",
    next_charge_at: null,
    is_anonymous: false,
    message: null,
    message_status: "none",
    created_at: "2026-11-05T09:00:00Z",
  },
  orphan: { id: "o", code: "C-7", display_name: "Amina", country: "LK", age_band: "6-9" },
  months: [m],
  totals: { paid: 39.95, refunded_amount: 5.05, months_paid: 1, months_delivered: 0 },
});
const lookup = (
  refunded: number,
  status: "paid" | "refunded" = "paid",
): Extract<PaymentLookup, { found: true }> => ({
  found: true,
  invoice_no: "INV-2026-000777",
  provider: "creem",
  provider_payment_id: null,
  amount: 45,
  refunded_amount: refunded,
  currency: "USD",
  status,
  paid_at: "2026-11-05T09:00:00Z",
  sponsorship_id: "11111111-1111-4111-8111-111111111111",
  month: "2026-11",
  orphan: "Amina",
  orphan_code: "C-7",
  month_receipt: "ABCD-EF01-2345",
  delivery_status: null,
  anchor: null,
});
const text = (locale: Locale, node: ReactElement) =>
  renderToStaticMarkup(h(LocaleProvider, { locale, children: node }))
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u2066-\u2069\u200e\u200f\u061c]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ");

const SAYS = {
  ar: {
    self: /دُفع [^،]*45\.00[^،]*، ورُدّ إليك منه [^ ]*5\.05/,
    any: /دُفع [^،]*45\.00[^،]*، ورُدّ منه [^ ]*5\.05/,
  },
  en: {
    self: /\$45\.00 paid, \$5\.05 of it returned to you/,
    any: /\$45\.00 paid, \$5\.05 of it returned/,
  },
} as const;

describe.each(["ar", "en"] as const)("ما رُدّ من دفعةٍ يُقال في سطرٍ واحد (%s)", (locale) => {
  it("رحلة الكفالة: المبلغان بعملتهما، والفاتورة تقول ما رُدّ منها، والإيصال باقٍ", () => {
    const now = new Date("2026-11-20T00:00:00Z");
    const out = text(locale, h(SponsorshipJourney, { ledger: ledger(month), now }));
    expect(out).toMatch(SAYS[locale].self);
    expect(out).toContain("INV-2026-000777");
    expect(out).toContain("ABCD-EF01-2345");
    const clean = text(locale, h(SponsorshipJourney, { ledger: ledger(whole), now }));
    expect(clean).not.toMatch(/5\.05|رُدّ إليك|returned to you/);
  });

  it("رقم المزوّد مطويٌّ يُفتح لمن سأله بنكه، والظاهر رقم الفاتورة وتاريخها", () => {
    const m = {
      ...whole,
      payments: [{ ...whole.payments![0]!, provider_payment_id: "tran_7QxZ9" }],
    };
    const html = renderToStaticMarkup(
      h(LocaleProvider, {
        locale,
        children: h(SponsorshipJourney, {
          ledger: ledger(m),
          now: new Date("2026-11-20T00:00:00Z"),
        }),
      }),
    );
    const fold = html.match(/<details[^>]*data-bank-ref[^>]*>.*?<\/details>/)?.[0] ?? "";
    expect(fold).toContain("tran_7QxZ9");
    expect(fold).not.toMatch(/^<details[^>]*\sopen/);
    expect(fold).toMatch(locale === "ar" ? /إن سألك عنه بنكك/ : /if your bank asks/);
    const shown = html.replace(fold, "");
    expect(shown).not.toContain("tran_7QxZ9");
    expect(shown).toContain("INV-2026-000777");
    expect(shown).toContain(formatDate("2026-11-05T09:00:00Z", locale));
  });

  it("البحث بالفاتورة: للكافل وللإدارة، والمردودة كلّها تقولها حالها", () => {
    expect(text(locale, h(LookupResult, { r: lookup(5.05) }))).toMatch(SAYS[locale].any);
    expect(text(locale, h(LookupResult, { r: lookup(0) }))).not.toMatch(/رُدّ منه|returned/);
    const full = text(locale, h(LookupResult, { r: lookup(45, "refunded") }));
    expect(full).toMatch(locale === "ar" ? /مُردّة/ : /Refunded/);
    expect(full).not.toMatch(/رُدّ منه|of it returned/);
  });

  it("سجلّ الأثر: السطر نفسه، والمجموع صافيه", () => {
    const out = text(locale, h(EvidenceLedger, { rows: evidenceFromLedger(ledger(month)) }));
    expect(out).toMatch(SAYS[locale].self);
    // the total is the net the lines add up to, never rounded back to what was paid
    expect(out).toContain("39.95");
  });

  it("المردود كلّه: قدره، وأنّه رُدّ كلّه، ولا يُقال إنه بانتظار الدفع", () => {
    const now = new Date("2026-11-20T00:00:00Z");
    const whole =
      locale === "ar"
        ? /دُفع [^،]*45\.00[^،]*، ورُدّ إليك كلّه/
        : /\$45\.00 paid, all of it returned to you/;
    expect(text(locale, h(SponsorshipJourney, { ledger: ledger(back), now }))).toMatch(whole);
    expect(text(locale, h(EvidenceLedger, { rows: evidenceFromLedger(ledger(back)) }))).toMatch(
      whole,
    );
  });
});
