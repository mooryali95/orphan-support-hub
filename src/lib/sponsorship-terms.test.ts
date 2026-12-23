import { describe, expect, it } from "vitest";

import { evidenceFromLedger, evidenceTotals } from "./impact-evidence";
import type { SponsorshipLedger } from "./ledger.functions";
import { myImpact } from "./my-impact";
import { paidTerms } from "./sponsorship-terms";
import type { MySponsorship } from "./sponsorships.functions";

describe("ما يُخصم وما يُقيَّد", () => {
  it("بعملة الحاجة: المبلغ كما هو ولا شيء بجانبه", () => {
    expect(paidTerms({ amount: "50.00", currency: "EUR", charge_currency: null })).toEqual({
      amount: 50,
      currency: "EUR",
    });
  });

  it("بعملةٍ أخرى: الكافل يقرأ ما خُصم منه، والمقيَّد يبقى لحصّته من حاجة الطفل", () => {
    const t = paidTerms({
      amount: "50.00",
      currency: "EUR",
      charge_amount: "54.00",
      charge_currency: "USD",
    });
    expect(t).toEqual({
      amount: 54,
      currency: "USD",
      credited: { amount: 50, currency: "EUR" },
    });
    const s = {
      ...t,
      id: "s1",
      type: "monthly",
      status: "active",
      created_at: "2026-01-10T00:00:00Z",
      started_at: "2026-02-15T00:00:00Z",
      orphan: {
        id: "o1",
        display_name: "سارة",
        code: "K-1",
        monthly_need: 100,
        funded_monthly: 50,
        currency: "EUR",
      },
    } as MySponsorship;
    expect(myImpact([s]).children[0]).toMatchObject({
      share: 0.5,
      amount: 50,
      currency: "EUR",
      need: 100,
    });
  });

  it("مبلغٌ بعملةٍ لا سعر لها لا يُقاس بحاجةٍ بعملةٍ أخرى", () => {
    const s = {
      ...paidTerms({ amount: 500, currency: "EGP" }),
      id: "s2",
      type: "monthly",
      status: "active",
      created_at: "2026-01-10T00:00:00Z",
      started_at: "2026-02-15T00:00:00Z",
      orphan: {
        id: "o1",
        display_name: "سارة",
        code: "K-1",
        monthly_need: 50,
        funded_monthly: 0,
        currency: "USD",
      },
    } as MySponsorship;
    expect(myImpact([s]).children[0]).toMatchObject({ share: 0, need: 0, currency: "EGP" });
  });

  it("سجلّ الكفالة ومجموع «أثري» بعملة ما دُفع: 54 دولاراً لا تُقرأ 54 يورو", () => {
    const l = {
      sponsorship: {
        id: "s1",
        amount: 54,
        currency: "USD",
        credited_amount: 50,
        credited_currency: "EUR",
      },
      orphan: { id: "o1", display_name: "سارة", code: "K-1" },
      months: [
        {
          month: "2026-12-01",
          upcoming: false,
          due: 54,
          paid: 54,
          net: 54,
          payment_status: "paid",
          delivery_status: null,
          delivered_at: null,
        },
      ],
      totals: { paid: 54, months_paid: 1, months_delivered: 0 },
    } as unknown as SponsorshipLedger;
    const rows = evidenceFromLedger(l);
    expect(rows[0]).toMatchObject({ amount: 54, currency: "USD" });
    expect(evidenceTotals(rows).given).toEqual([{ currency: "USD", amount: 54 }]);
  });
});
