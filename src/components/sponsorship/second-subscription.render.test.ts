/**
 * كفالةٌ لها اشتراكان (دفع صاحبها صفحتين): ما لم يتأكّد إلغاء الثاني قد يُخصم به بعد أن تنتهي، فلا تقول شاشةٌ لصاحبها
 * «لن يُخصم منك شيء بعدها». وتقولها كلُّ شاشةٍ لمن لا اشتراك ثانياً له، كما كانت.
 */
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/locale";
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
    chain["handler"] = (fn: unknown) => fn;
    return chain;
  },
  createIsomorphicFn: () => ({
    client: () => ({ server: () => () => "ar" }),
    server: () => ({ client: () => () => "ar" }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
// نصُّ الحوار يُقرأ بلا فتحه.
vi.mock("@/components/ui/dialog", () => {
  const plain = ({ children }: { children?: ReactNode }) => createElement("div", null, children);
  return {
    DialogDescription: plain,
    DialogFooter: plain,
    DialogHeader: plain,
    DialogTitle: plain,
  };
});

const { ManageSponsorship } = await import("./ManageSponsorship");
const { CancelForm } = await import("./SponsorshipControls");
const { ChildExitNote } = await import("./ChildExitNote");
const { useStateWords } = await import("./state-words");
const { listMySponsorships } = await import("@/lib/sponsorships.functions");

const ID = "11111111-1111-4111-8111-111111111111";
const base = {
  id: ID,
  amount: 50,
  currency: "USD",
  type: "monthly",
  status: "active",
  created_at: "2026-09-01T00:00:00Z",
  started_at: "2026-09-02T00:00:00Z",
  paused_until: null,
  cancel_effective_at: null,
  provider_subscription_id: "sub_1",
  orphan: { id: "o1", display_name: "سلمى", code: "C-7", monthly_need: 50, funded_monthly: 50 },
} as MySponsorship;
const ending = { ...base, cancel_effective_at: "2027-01-16T00:00:00Z" };
const paused = { ...base, status: "paused" } as MySponsorship;
const left = { ...base, status: "completed", end_reason: "child_exit" } as MySponsorship;

const manage = () => createElement(ManageSponsorship, { sponsorshipId: ID });
const cancel = (s: MySponsorship) =>
  createElement(CancelForm, {
    s,
    name: "سلمى",
    card: true,
    onAlternative: () => {},
    onDone: async () => {},
  });
const SCREENS: Array<[string, MySponsorship, (s: MySponsorship) => ReactNode]> = [
  ["صفحة الإدارة لكفالةٍ جارية", base, manage],
  ["صفحة الإدارة لكفالةٍ طُلب إنهاؤها", ending, manage],
  ["صفحة الإدارة لكفالةٍ موقوفة", paused, manage],
  ["حوار الإنهاء", base, cancel],
  ["حوار إنهاء الموقوفة", paused, cancel],
  ["سطر خروج الطفل", left, (s) => createElement(ChildExitNote, { s })],
];

async function text(s: MySponsorship, node: ReactNode, locale: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  client.setQueryData(["my-sponsorships"], { sponsorships: [s], error: null });
  client.setQueryData(["child-exit-reason", ID], { reason: "graduated" });
  client.setQueryData(["ledger", ID], { ok: true, ledger: null });
  const { prelude } = await prerender(
    createElement(
      LocaleProvider,
      { locale, children: null },
      createElement(QueryClientProvider, { client }, node),
    ),
  );
  return (await new Response(prelude).text())
    .replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, " ")
    .replace(/[\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ");
}

const PROMISE: Record<string, RegExp> = {
  ar: /يُخصم منك شيء|يُحصَّل منك شيء|بلا أيّ تحصيل/,
  en: /nothing (more )?is c|nothing collected|nothing (more )?will be charged|not be charged/i,
};

describe("الوعد بألّا يُخصم شيءٌ بعد النهاية", () => {
  for (const [name, s, node] of SCREENS)
    for (const locale of ["ar", "en"])
      it(`${name} (${locale}): يُقال لمن لا ثانيَ له، ولا يُقال والثاني حيّ`, async () => {
        const said = await text(s, node(s), locale);
        expect(said).toMatch(PROMISE[locale]!);
        const live = { ...s, second_live: true };
        const quiet = await text(live, node(live), locale);
        expect(quiet).not.toMatch(PROMISE[locale]!);
        // تبقى الجملة جملةً: لا فاصلة معلّقة ولا مسافة مزدوجة قبل نقطة.
        expect(quiet).not.toMatch(/[،,] ?\.|\.\s?\.(?!\.)/);
        expect(quiet.length).toBeGreaterThan(said.length * 0.6);
      });
});

describe("كلمة الحال والثاني حيّ", () => {
  const word = (s: MySponsorship, charge: string, locale: string) => {
    const Word = () => createElement("i", null, useStateWords()(s, charge));
    return text(s, createElement(Word), locale);
  };
  // خصمٌ آخر للكفالة نفسها ما زال يجري: لا يُقال إن خصمها أُوقف، ولا إنه متوقّف.
  it.each([
    ["stopped", "ar", "أوقفنا خصمها الشهري", "موقوفة الآن"],
    ["released", "ar", "خصمها متوقّف", "موقوفة الآن"],
    ["stopped", "en", "We stopped its monthly charge", "Paused now"],
    ["released", "en", "Its charge is stopped", "Paused now"],
  ])("%s (%s) تُقال لمن لا ثانيَ له وحده", async (charge, locale, said, quiet) => {
    expect(await word(paused, charge, locale)).toContain(said);
    expect((await word({ ...paused, second_live: true }, charge, locale)).trim()).toBe(quiet);
  });
});

describe("كفالات صاحب الجلسة تقول إن كان لها اشتراكٌ ثانٍ", () => {
  const list = async (rpc: () => Promise<{ data: unknown; error: unknown }>) => {
    const rows = [{ ...base }, { ...base, id: "s2" }];
    const from = () => ({
      select: () => ({ eq: () => ({ order: async () => ({ data: rows, error: null }) }) }),
    });
    const fn = listMySponsorships as unknown as (a: unknown) => Promise<{
      sponsorships: MySponsorship[];
      error: string | null;
    }>;
    const res = await fn({ context: { userId: "u1", supabase: { from, rpc } } });
    expect(res.error).toBeNull();
    return res.sponsorships.map((x) => !!x.second_live);
  };
  it("يُؤخذ من القاعدة، وما تعذّرت قراءته يُعامَل كأنه حيّ فلا يُوعد بشيء", async () => {
    expect(
      await list(async () => ({ data: { sponsorships: [], second: ["s2"] }, error: null })),
    ).toEqual([false, true]);
    expect(await list(async () => ({ data: { sponsorships: [] }, error: null }))).toEqual([
      false,
      false,
    ]);
    expect(await list(async () => ({ data: null, error: { message: "down" } }))).toEqual([
      true,
      true,
    ]);
  });
});
