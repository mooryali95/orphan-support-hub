import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LocaleProvider } from "@/lib/locale";
import type { SponsorshipLedger } from "@/lib/ledger.functions";

import { ImpactLens } from "./ImpactLens";

const src = readFileSync(new URL("./ImpactLens.tsx", import.meta.url), "utf8");

const ledger = (status: string): SponsorshipLedger => ({
  sponsorship: {
    id: "sp1",
    amount: 50,
    currency: "USD",
    status,
    type: "monthly",
    started_at: "2026-01-05T00:00:00Z",
    next_charge_at: null,
    is_anonymous: false,
    message: null,
    message_status: "none",
    created_at: "2026-01-01T00:00:00Z",
  },
  orphan: {
    id: "o1",
    code: "K-1",
    display_name: "Amina",
    country: "Senegal",
    country_code: "SN",
    age_band: "6-9",
  },
  months: [
    {
      month: "2026-01-01",
      upcoming: false,
      due: 50,
      paid: 50,
      payment_status: "paid",
      delivery_status: "delivered",
      delivered_at: null,
      receipt: "R1",
    },
  ],
  totals: { paid: 50, months_paid: 1, months_delivered: 1 },
});

const render = (status: string, locale = "ar", sample = false) =>
  renderToStaticMarkup(
    createElement(
      LocaleProvider as never,
      { locale } as never,
      createElement(ImpactLens, {
        ledgers: [ledger(status)],
        qualification: [],
        inKind: [],
        sample,
      }),
    ),
  );

describe("ImpactLens render", () => {
  it("renders nothing without support", () => {
    expect(
      renderToStaticMarkup(
        createElement(ImpactLens, { ledgers: [], qualification: [], inKind: [] }),
      ),
    ).toBe("");
  });

  it("renders the timeline with a text label beside each shape and no photo or amount", () => {
    const html = render("active");
    expect(html).toContain("أثرك");
    expect(html).toContain("data-person-list");
    expect(html).toContain('data-shape="sponsorship"');
    expect(html).toContain("كفالة");
    expect(html).toContain("min-h-11");
    expect(html).not.toMatch(/<img/);
    expect(html).not.toMatch(/USD|\$|50/);
    expect(html).not.toContain("<h1");
  });

  it("shows the child name only to the authorized sponsor", () => {
    expect(render("active")).toContain("Amina");
    const pending = render("pending_payment");
    expect(pending).not.toContain("Amina");
    expect(pending).toContain("طفلٌ في السنغال");
  });

  it("speaks English and marks sample data", () => {
    const html = render("active", "en", true);
    expect(html).toContain("Your impact");
    expect(html).toContain("data-sample-chip");
  });
});
