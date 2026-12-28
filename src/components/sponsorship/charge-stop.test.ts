/**
 * خصمٌ أوقفته المنصّة، على شاشات صاحبه: يُقال كما هو بلا سبب، والزرّ حين تصير المتابعة بيده وحده،
 * ولا يُنسب إلى مزوّد الدفع ما فعلناه نحن.
 */
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import type { ChargeState } from "@/lib/billing.functions";
import type { MySponsorship } from "@/lib/sponsorships.functions";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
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

const { SponsorshipChildPage } = await import("./SponsorshipChildPage");
const { ActionStrip } = await import("./ActionStrip");
const { MyChildrenNow } = await import("@/components/impact/MyChildrenNow");
const { ManageSponsorship } = await import("./ManageSponsorship");
const { markResumed } = await import("./giving-state");

const ID = "11111111-1111-4111-8111-111111111111";
const ORPHAN = "22222222-2222-4222-8222-222222222222";

const sponsorship = (over: Partial<MySponsorship> = {}) =>
  ({
    id: ID,
    amount: 50,
    currency: "USD",
    type: "monthly",
    status: "paused",
    created_at: "2026-09-01T00:00:00Z",
    started_at: "2026-09-02T00:00:00Z",
    paused_until: null,
    cancel_effective_at: null,
    provider_subscription_id: "sub_1",
    orphan: { id: ORPHAN, display_name: "سلمى", code: "C-7", monthly_need: 50, funded_monthly: 50 },
    ...over,
  }) as MySponsorship;

/** `resumed`: أعادها صاحبها للتوّ، وهذا موعد خصمها القادم */
type Case = {
  charge?: ChargeState;
  known?: boolean;
  s?: MySponsorship;
  resumed?: string;
  /** ربطها بعد أن أُلغي اشتراكها: متابعتها قبل هذا اليوم */
  by?: string;
};

async function html(
  node: ReactNode,
  { charge = "on", known = true, s = sponsorship(), resumed, by }: Case,
) {
  const qc = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  qc.setQueryData(["ledger", ID], {
    ok: true,
    ledger: {
      sponsorship: {
        id: ID,
        amount: 50,
        currency: "USD",
        status: s.status,
        type: "monthly",
        started_at: s.started_at,
        next_charge_at: resumed ?? null,
        is_anonymous: false,
        message: null,
        message_status: "none",
        created_at: s.created_at,
      },
      orphan: { id: ORPHAN, code: "C-7", display_name: "سلمى", country: "SN", age_band: "6-9" },
      months: [],
      totals: { paid: 0, months_paid: 0, months_delivered: 0 },
    },
  });
  if (known)
    qc.setQueryData(["giving-state"], {
      ok: true,
      sponsorships: [{ id: ID, past_due_month: null, charge, ...(by ? { continue_by: by } : {}) }],
    });
  qc.setQueryData(["reports", ORPHAN], { ok: true, reports: [] });
  qc.setQueryData(
    ["sponsor-qualification", ORPHAN],
    JSON.stringify({ allowed: true, programs: [], growth: [] }),
  );
  qc.setQueryData(["my-sponsorships"], { sponsorships: [s], error: null });
  if (resumed) markResumed(qc, ID);
  const { prelude } = await prerender(createElement(QueryClientProvider, { client: qc }, node));
  return (await new Response(prelude).text())
    .replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, " ")
    .replace(/[⁦-⁩]/g, "")
    .replace(/\s+/g, " ");
}
const strip = (c: Case) =>
  html(
    createElement(ActionStrip, { list: [c.s ?? sponsorship()], onPay: () => {}, paying: null }),
    c,
  );
const SCREENS: Record<string, (c: Case) => Promise<string>> = {
  card: (c) => html(createElement(MyChildrenNow, { list: [c.s ?? sponsorship()] }), c),
  page: (c) => html(createElement(SponsorshipChildPage, { sponsorshipId: ID }), c),
  manage: (c) => html(createElement(ManageSponsorship, { sponsorshipId: ID }), c),
};

const STOPPED = "أوقفنا الخصم الشهري لهذه الكفالة";
const RELEASED = "يمكنك الآن متابعة هذه الكفالة";
const NEUTRAL = "هذه الكفالة موقوفة الآن";
const PRESS = "تابع الكفالة";
/** الجملة نفسها تذكر الزرّ باسمه بين قوسين: تُعدّ الأزرار بعدها */
const buttons = (text: string) => text.replaceAll(`«${PRESS}»`, "").split(PRESS).length - 1;

describe("خصمٌ أوقفناه نحن", () => {
  for (const [name, screen] of Object.entries(SCREENS))
    it(`${name}: يقول إننا أوقفناه، بلا زرٍّ ولا سبب ولا ذكرٍ للمزوّد`, async () => {
      const text = await screen({ charge: "stopped" });
      expect(text).toContain(STOPPED);
      expect(text).toContain("لا شيء مطلوب منك الآن");
      expect(buttons(text)).toBe(0);
      expect(text).not.toMatch(
        /أوقف مزوّد الدفع|الإيقاف من مزوّد|يُرفع الإيقاف|تجميد|مراجعة أمنية/,
      );
    });

  it("«يحتاج إجراءك» لا يطلب منه شيئاً", async () => {
    expect((await strip({ charge: "stopped" })).trim()).toBe("");
  });

  it("يقول أين ما دفعه وأين يظهر زرّه، ويفتح باباً إلى إنسان (S16)", async () => {
    for (const screen of ["page", "manage"]) {
      const text = await SCREENS[screen]!({ charge: "stopped" });
      expect(text, screen).toContain("ما دفعته محفوظ في سجلّك");
      expect(text, screen).toContain("تجد زرّها هنا");
      expect(text, screen).not.toContain("إلا إن وافقت هنا");
      // بابٌ واحد في الشاشة، في الصندوق نفسه
      expect(text.split("تواصل معنا").length - 1, screen).toBe(1);
    }
  });

  it("بعد المتابعة يبقى سطرٌ بحالها وموعد دفعتها القادمة (S16)", async () => {
    const node = createElement(SponsorshipChildPage, { sponsorshipId: ID });
    const running = { s: sponsorship({ status: "active" }) };
    expect(await html(node, running)).not.toContain("عادت كفالة");
    const text = await html(node, { ...running, resumed: "2099-01-04T00:00:00Z" });
    expect(text).toContain("عادت كفالة سلمى جارية.");
    expect(text).toMatch(/الدفعة القادمة في .*2099/);
  });

  it("إنهاؤها لا يعده بشهرٍ يصل الطفل", async () => {
    const text = await SCREENS["manage"]!({ charge: "stopped" });
    expect(text).toContain("لن يُخصم منك شيء بعدها");
    expect(text).not.toContain("فيصل الطفلَ كاملاً");
    expect(text).not.toContain("استأنف");
  });
});

describe("صارت المتابعة بيده", () => {
  it("«أثري» يعرض زرّاً واحداً، والبطاقة تقولها بلا زرّ", async () => {
    const text = await strip({ charge: "released" });
    expect(text).toContain("سلمى");
    expect(text).toContain(RELEASED);
    expect(buttons(text)).toBe(1);
    const card = await SCREENS["card"]!({ charge: "released" });
    expect(card).toContain(RELEASED);
    expect(buttons(card)).toBe(0);
  });
  it("وصفحتا الكفالة وإدارتها زرّاً واحداً في كلٍّ منهما", async () => {
    for (const k of ["page", "manage"])
      expect(buttons(await SCREENS[k]!({ charge: "released" }))).toBe(1);
  });
});

describe("ربطها بحسابه بعد أن أُلغي اشتراكها", () => {
  const late: Case = { by: "2027-02-08", s: sponsorship({ provider_subscription_id: null }) };
  it("يُقال له ما حدث وإلى متى وزرُّه، ولا يُقال «لا شيء مطلوب منك»", async () => {
    for (const [name, screen] of [...Object.entries(SCREENS), ["strip", strip] as const]) {
      const text = await screen(late);
      expect(text, name).toContain("الخصم الشهري لهذه الكفالة متوقّف");
      expect(text, name).toMatch(
        /الطفل محفوظ لك حتى [^.]*2027[^.]*\. إن لم تُتابَع الكفالة قبل ذلك انتهت/,
      );
      expect(text, name).not.toMatch(new RegExp(`لا شيء مطلوب منك|${NEUTRAL}|${STOPPED}`));
      expect(buttons(text), name).toBe(name === "card" ? 0 : 1);
      // قد يكون المانع منّا: يعرف من يراسل قبل أن يمضي يومه
      if (name === "page" || name === "manage") expect(text, name).toContain("تواصل معنا");
    }
  });
});

describe("ما لم نوقفه نحن", () => {
  it("موقوفةٌ عند المزوّد: لا يُنسب إلينا ولا يُعرض زرّ، وقبل أن تُعرف حالها لا يُقال شيء", async () => {
    for (const [name, screen] of Object.entries(SCREENS)) {
      const text = await screen({ charge: "on" });
      expect(text, name).toContain(NEUTRAL);
      expect(text, name).not.toContain(STOPPED);
      expect(buttons(text), name).toBe(0);
      expect(await screen({ known: false }), name).not.toMatch(
        new RegExp(`${NEUTRAL}|${STOPPED}|${RELEASED}`),
      );
    }
  });
  it("إيقافٌ بطلبه، أو كفالةٌ جارية أو في طريقها إلى النهاية: كما كانت", async () => {
    const until = "2027-06-01T00:00:00Z";
    for (const over of [
      { status: "active" as const },
      { paused_until: until },
      { cancel_effective_at: until },
    ])
      for (const [name, screen] of Object.entries(SCREENS))
        expect(await screen({ charge: "on", s: sponsorship(over) }), name).not.toMatch(
          new RegExp(`${NEUTRAL}|${STOPPED}|${RELEASED}`),
        );
    expect(await SCREENS["manage"]!({ s: sponsorship({ paused_until: until }) })).toContain(
      "استأنف",
    );
  });
});
