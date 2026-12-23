import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/locale";
import type { MyImpact } from "@/lib/my-impact";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => h("a", null, children),
}));
vi.mock("@/components/impact/ChildStanding", () => ({ ChildStanding: () => null }));
vi.mock("@/components/impact/ImpactMoment", () => ({ ImpactMoment: () => null }));

/** لكلّ كفالةٍ شهرٌ مدفوع واحد بعشرة، وموعد خصمها القادم في يومٍ يخصّها. */
vi.mock("@/components/sponsorship/ledger-query", () => ({
  useLedgers: (ids: readonly string[]) =>
    ids.map((id) => ({
      isLoading: false,
      data: {
        ok: true,
        ledger: {
          sponsorship: { id, currency: "USD", next_charge_at: `2027-01-${20 - Number(id)}` },
          orphan: { display_name: `child ${id}` },
          totals: { months_paid: 1, months_delivered: 0 },
          months: [
            {
              month: "2026-12",
              upcoming: false,
              due: 10,
              paid: 10,
              refunded_amount: 0,
              net: 10,
              payment_status: "paid",
              delivery_status: null,
              delivered_at: null,
              receipt: null,
              payments: [],
            },
          ],
        },
      },
    })),
}));

const { MyEvidence } = await import("./MyEvidence");
const impact = { children: [{ name: "child 1" }] } as unknown as MyImpact;

describe("سجلّ الأثر الموثّق في «أثري»", () => {
  it("مجموعه من الكفالات كلّها، فلا يخالف المجموع الذي فوقه في الصفحة نفسها", () => {
    const ids = Array.from({ length: 9 }, (_, i) => String(i + 1));
    const out = renderToStaticMarkup(
      h(LocaleProvider, {
        locale: "en",
        children: h(MyEvidence, { impact, sponsorshipIds: ids }),
      }),
    ).replace(/<[^>]+>/g, " ");
    expect(out).toContain("$90");
    expect(out).toContain("Show 5 earlier months");
    // وموعد الدفعة القادمة أقربُها، ولو كان في كفالةٍ بعد السادسة
    expect(out).toMatch(/11 Jan|Jan 11|11\/01|01\/11/);
  });
});
