import { createElement as h, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { formatDate } from "@/lib/format";
import type { LedgerMonth, SponsorshipLedger } from "@/lib/ledger.functions";
import { LocaleProvider, type Locale } from "@/lib/locale";
import type { MySponsorship } from "@/lib/sponsorships.functions";

/**
 * ما لم تُفتح دولة الطفل للتحويل لا يُذكر للكافل تحويلٌ ولا وصول، لا بالإثبات ولا بالنفي: «لم يُسجَّل
 * تحويله» و«أشهر وصلت 0» خبران لا نعرفهما، وقد يكون سُجّل. تقول الشاشات ما نعرفه: دُفع، وبأيّ إيصال.
 */
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => h("a", null, children),
  useNavigate: () => () => {},
}));
vi.mock("@/lib/data-port", async (load) => ({
  ...(await load<Record<string, unknown>>()),
  useDataFn: (_key: string, fn: unknown) => fn,
}));
let current: SponsorshipLedger;
vi.mock("@/components/sponsorship/ledger-query", () => ({
  useLedger: () => ({ data: { ok: true, ledger: current }, isPending: false }),
  useLedgers: (ids: readonly string[]) =>
    ids.map(() => ({ isLoading: false, dataUpdatedAt: 1, data: { ok: true, ledger: current } })),
}));
vi.mock("@/components/impact/ChildStanding", () => ({ ChildStanding: () => null }));
vi.mock("@/components/impact/ImpactMoment", () => ({ ImpactMoment: () => null }));

const { MyChildrenNow } = await import("@/components/impact/MyChildrenNow");
const { MyEvidence } = await import("@/components/impact/MyEvidence");
const { ImpactStatement } = await import("@/components/impact/ImpactStatement");
const { SponsorshipJourney } = await import("./SponsorshipJourney");
const { SponsorshipReport } = await import("./SponsorshipReport");
const { LookupResult } = await import("./PaymentLookup");

// التقرير يفتح على سنة اليوم: يُثبَّت اليوم فلا يسقط الفحص برأس السنة
beforeAll(() => void vi.useFakeTimers({ now: new Date("2026-12-20T09:00:00Z") }));
afterAll(() => void vi.useRealTimers());

const ID = "11111111-1111-4111-8111-111111111111";
const RECEIPT = "INV-2026-000777";
const CODE = "1F8C-657A-188C";
const month: LedgerMonth = {
  month: "2026-12",
  upcoming: false,
  due: 45,
  paid: 45,
  refunded_amount: 0,
  net: 45,
  payment_status: "paid",
  delivery_status: null,
  delivered_at: null,
  receipt: CODE,
  payments: [
    {
      invoice_no: RECEIPT,
      provider: "creem",
      provider_payment_id: null,
      amount: 45,
      refunded_amount: 0,
      currency: "USD",
      status: "paid",
      paid_at: "2026-12-05T09:00:00Z",
      receipt_url: null,
    },
  ],
};
const ledger = (country_open?: boolean): SponsorshipLedger => ({
  ...(country_open === undefined ? {} : { country_open }),
  sponsorship: {
    id: ID,
    amount: 45,
    currency: "USD",
    status: "active",
    type: "monthly",
    started_at: "2026-12-05T09:00:00Z",
    next_charge_at: null,
    is_anonymous: false,
    message: null,
    message_status: "none",
    created_at: "2026-12-05T09:00:00Z",
  },
  orphan: { id: "o", code: "C-7", display_name: "Amina", country: "LK", age_band: "6-9" },
  months: [month],
  totals: { paid: 45, months_paid: 1, months_delivered: 0 },
});
const mine = (o: Partial<MySponsorship> = {}) =>
  ({
    id: ID,
    amount: 45,
    currency: "USD",
    type: "monthly",
    status: "active",
    started_at: "2026-12-05T09:00:00Z",
    created_at: "2026-12-05T09:00:00Z",
    paused_until: null,
    cancel_effective_at: null,
    ended_at: null,
    end_reason: null,
    orphan: { id: "o", code: "C-7", display_name: "Amina", country: "LK" },
    ...o,
  }) as unknown as MySponsorship;

const html = (locale: Locale, el: ReactElement) =>
  renderToStaticMarkup(
    h(
      QueryClientProvider,
      { client: new QueryClient() },
      h(LocaleProvider, { locale, children: el }),
    ),
  );
const text = (locale: Locale, el: ReactElement) =>
  html(locale, el)
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ");

const SCREENS: Record<string, () => ReactElement> = {
  "أطفالك الآن": () => h(MyChildrenNow, { list: [mine()] }),
  "سجلّ الأثر الموثّق": () =>
    h(MyEvidence, { impact: { children: [{ name: "Amina" }] } as never, sponsorshipIds: [ID] }),
  "كشف الأثر": () =>
    h(ImpactStatement, { list: [mine()], statementLink: ({ children }) => h("a", null, children) }),
  "رحلة الكفالة": () => h(SponsorshipJourney, { ledger: current }),
  التقرير: () => h(SponsorshipReport, { sponsorshipId: ID }),
};
/** أيّ خبرٍ عن تحويلٍ أو وصول، بإثباته أو نفيه؛ والجملة الواحدة الصادقة مستثناة. */
const NEWS = {
  ar: /حُو[ِّ]*ل|تحويل|وصل|سُل[ِّ]*م|مستند|ليس بعد/,
  en: /transferred|\btransfer\b|deliver|reached|not yet/i,
};
const ONE = {
  ar: /لا نعرض خبر التحويل هنا بعد\./g,
  en: /We don(?:'|&#x27;)t show transfer news here yet\./g,
};

describe("قبل أن تُفتح دولة الطفل للتحويل", () => {
  for (const [name, screen] of Object.entries(SCREENS))
    for (const locale of ["ar", "en"] as const)
      it(`«${name}» لا تذكر تحويلاً ولا وصولاً (${locale})`, () => {
        current = ledger(false);
        const out = text(locale, screen());
        expect((out.match(ONE[locale]) ?? []).length).toBeLessThanOrEqual(1);
        expect(out.replace(ONE[locale], "")).not.toMatch(NEWS[locale]);
        // والشاشة نفسها حين تُفتح الدولة، وفي التجربة، تقول الحال بخطواته
        current = ledger(true);
        expect(text(locale, screen())).toMatch(NEWS[locale]);
        current = ledger();
        expect(text(locale, screen())).toMatch(NEWS[locale]);
      });

  it("البحث عن دفعةٍ يجد إيصالها ولا يقول «لم يُسجَّل تحويلها»", () => {
    const r = {
      found: true,
      invoice_no: RECEIPT,
      provider: "creem",
      provider_payment_id: null,
      amount: 45,
      currency: "USD",
      status: "paid",
      created_at: "2026-12-05T09:00:00Z",
      month: "2026-12",
      delivery_status: null,
      anchor: null,
      receipt: CODE,
    } as never as Parameters<typeof LookupResult>[0]["r"];
    expect(text("ar", h(LookupResult, { r: { ...r, country_open: false } }))).not.toMatch(NEWS.ar);
    expect(text("ar", h(LookupResult, { r: { ...r, country_open: true } }))).toMatch(NEWS.ar);
  });
});

describe("شهرٌ لا شيء تحته", () => {
  it("سطرٌ يُقرأ لا بابٌ يُفتح على فراغ، والشهر المدفوع يُفتح على إيصاله", () => {
    const unpaid: LedgerMonth = { ...month, paid: 0, net: 0, payment_status: null };
    const buttons = (m: LedgerMonth, open = false) => {
      current = { ...ledger(open), months: [m] };
      return (html("ar", h(SponsorshipJourney, { ledger: current })).match(/aria-expanded/g) ?? [])
        .length;
    };
    expect(buttons({ ...unpaid, receipt: null, payments: [] })).toBe(0);
    expect(buttons(month)).toBeGreaterThan(0);
    // وحين يُقال التحويل ففي الشهر خطواته ولو لم يُدفع
    expect(buttons({ ...unpaid, receipt: null, payments: [] }, true)).toBeGreaterThan(0);
  });
});

describe("رقمٌ واحد اسمه «رقم الإيصال»", () => {
  it("يظهر رقم الإيصال في كلّ شاشة، ورمز التحقق باسمه حيث يُطلب وحده", () => {
    current = ledger(false);
    for (const [name, screen] of Object.entries(SCREENS)) {
      if (name === "كشف الأثر") continue;
      const out = text("ar", screen());
      expect(out, name).toContain(RECEIPT);
      if (out.includes(CODE)) expect(out, name).toMatch(new RegExp(`رمز التحقق[^\\d]*${CODE}`));
      expect(out, name).not.toMatch(/الفاتورة|مرجع الإيصال|يُحسب من حقائق/);
    }
  });
  it("رمز التحقق مطويٌّ في رحلة الكفالة", () => {
    current = ledger(false);
    const out = html("ar", h(SponsorshipJourney, { ledger: current }));
    const at = out.indexOf("data-month-code");
    expect(at).toBeGreaterThan(-1);
    expect(out.slice(0, at)).not.toContain(CODE);
    expect(out.slice(at)).toContain(CODE);
  });
});

describe("كفالةٌ سُجّل إنهاؤها", () => {
  it("«أطفالك الآن» تقول متى تنتهي وأنّ لا خصم بعدها، ولا تكتب لها مبلغاً شهرياً", () => {
    current = ledger(false);
    const at = "2027-01-23T09:00:00Z";
    const out = text("ar", h(MyChildrenNow, { list: [mine({ cancel_effective_at: at })] }));
    expect(out).toContain(
      `تنتهي في ${formatDate(at, "ar").replace(/[\u2066-\u2069]/g, "")}، ولا يُخصم منك شيء بعدها`,
    );
    expect(out).not.toMatch(/شهري/);
    expect(text("ar", h(MyChildrenNow, { list: [mine()] }))).toMatch(/شهري/);
  });
});
