import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "@/lib/locale";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...p }: { children: ReactNode; "data-today-row"?: string }) =>
    h("a", { "data-today-row": p["data-today-row"] }, children),
}));
vi.mock("@tanstack/react-start", async (load) => ({
  ...(await load<Record<string, unknown>>()),
  useServerFn: (fn: unknown) => fn,
}));
const row = (id: string, name: string, o: object = {}) => ({
  id,
  amount: 30,
  currency: "USD",
  type: "monthly",
  status: "active",
  paused_until: null,
  cancel_effective_at: null,
  orphan: { display_name: name },
  ...o,
});
vi.mock("@tanstack/react-query", async (load) => ({
  ...(await load<Record<string, unknown>>()),
  useQuery: () => ({
    isPending: false,
    isError: false,
    data: {
      sponsorships: [
        row("a", "Hamza"),
        row("b", "Sara"),
        row("c", "Omar", { status: "paused" }),
        row("d", "Ali", { status: "paused" }),
        row("e", "Noor", { status: "paused" }),
      ],
    },
  }),
}));
vi.mock("@/components/sponsorship/giving-state", () => ({
  useChargeStates: () => ({ c: "stopped", d: "released", e: "late" }),
  usePastDue: () => ({ a: "2026-12" }),
}));
vi.mock("@/components/sponsorship/SponsorActions", () => ({ SponsorActions: () => null }));
vi.mock("@/components/support/ContactLine", () => ({ ContactLine: () => null }));

const { SponsorToday } = await import("./SponsorToday");

describe("«اليوم» يقول حال كلّ كفالةٍ كما هي", () => {
  const read = (locale: string) => {
    const out = renderToStaticMarkup(h(LocaleProvider, { locale, children: h(SponsorToday) }));
    return [...out.matchAll(/data-today-row="[^"]*">(.*?)<\/a>/g)].map((m) =>
      m[1]!.replace(/<[^>]+>/g, " "),
    );
  };
  it("ما لم يكتمل دفعها لا يُقال عنها «جارية»، وما أوقفنا خصمها وما يمكن متابعتها بلفظهما", () => {
    const rows = read("ar");
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatch(/Hamza.*لم يكتمل دفعها/);
    expect(rows[0]).not.toContain("جارية");
    expect(rows[1]).toMatch(/Sara.*جارية/);
    expect(rows[2]).toMatch(/Omar.*أوقفنا خصمها الشهري، ولا شيء مطلوب منك/);
    expect(rows[3]).toMatch(/Ali.*يمكنك متابعتها الآن/);
  });
  it("ومن ربطها بعد مهلتها يُقال له إن خصمها متوقّف، ولا يُوعد أنه يستطيع متابعتها الآن", () => {
    expect(read("ar")[4]).toMatch(/Noor.*خصمها الشهري متوقّف/);
    expect(read("ar")[4]).not.toMatch(/يمكنك|الآن/);
    expect(read("en")[4]).toMatch(/Noor.*Its monthly charge is stopped/);
    expect(read("en")[4]).not.toMatch(/you can|now/i);
  });
});
