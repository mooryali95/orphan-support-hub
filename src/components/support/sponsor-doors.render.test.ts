/** أبوابٌ يحتاجها من دفع: إلى إنسان، وإلى كفالته، ورسالةُ إيصالٍ لا يمنعها قفلٌ نُسي. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = { demo: false };
vi.mock("@/lib/demo-mode", () => ({ useDemo: () => session.demo }));
vi.mock("@tanstack/react-router", () => ({
  Link: (p: { to: string; search?: Record<string, string>; children: ReactNode }) =>
    createElement(
      "a",
      { href: p.to + (p.search ? `?${new URLSearchParams(p.search)}` : "") },
      p.children,
    ),
}));
vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));

const { ContactLine } = await import("./ContactLine");
const { WorkspacesBoard } = await import("@/components/workspaces/WorkspacesBoard");
const { default: PlatformHolds } = await import("@/components/admin/PlatformHolds");

async function html(node: ReactNode, seed: [readonly unknown[], unknown][] = []) {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  for (const [key, value] of seed) qc.setQueryData(key, value);
  const { prelude } = await prerender(createElement(QueryClientProvider, { client: qc }, node));
  return (await new Response(prelude).text()).replace(/[⁦-⁩]/g, "").replaceAll("&amp;", "&");
}

beforeEach(() => void (session.demo = false));

describe("«تواصل معنا» في شاشةٍ تذكر مالاً (S3)", () => {
  it("يحمل موضوع الدفع ورقم الإيصال", async () => {
    expect(await html(createElement(ContactLine, { receipt: "INV-2026-000001" }))).toContain(
      'href="/contact?about=payment&ref=INV-2026-000001"',
    );
    expect(await html(createElement(ContactLine))).toContain('href="/contact?about=payment"');
  });
  it("ولا يظهر في التجربة: لا مال فيها يُسأل عنه", async () => {
    session.demo = true;
    expect(await html(createElement(ContactLine))).toBe("");
  });
});

describe("«كفالاتي» في «بواباتي» (S8)", () => {
  const board = (over: object) =>
    html(createElement(WorkspacesBoard), [
      [
        ["workspaces"],
        {
          workspaces: {
            admin: false,
            offices: [],
            donor_entities: [],
            care_org: false,
            guardian: false,
            pledges: 0,
            ...over,
          },
        },
      ],
      [["my-country-access"], { ok: true, data: { countries: [] } }],
    ]);
  it("من ربط كفالته الآن يرى واحدة، لا «عددها 0»", async () => {
    const text = await board({ sponsorships: 1 });
    expect(text).toContain("الكفالات: 1");
    expect(text).not.toMatch(/التعهّدات|: 0/);
  });
  it("ومن له الاثنان يراهما منفصلين، ومن ليس له شيءٌ لا يقرأ صفراً", async () => {
    expect(await board({ sponsorships: 2, pledges: 3 })).toContain("الكفالات: 2 · التعهّدات: 3");
    const none = await board({ sponsorships: 0 });
    expect(none).toContain("ما تكفله وما تدعمه");
    expect(none).not.toMatch(/: 0/);
  });
});

describe("قفل الدفع لا يُرفع قبل قفل البريد دون تنبيه (S11)", () => {
  const holds = (email: boolean) =>
    html(createElement(PlatformHolds), [
      [
        ["platform-holds"],
        {
          ok: true,
          data: {
            payments_on_hold: true,
            email_on_hold: email,
            me: "a",
            pending: [],
            recent: [],
          },
        },
      ],
    ]);
  it("ينبّه في بطاقة الدفع وحدها ما دام البريد مغلقاً", async () => {
    expect((await holds(true)).split("ارفع قفل البريد أوّلاً").length - 1).toBe(1);
    expect(await holds(false)).not.toContain("ارفع قفل البريد أوّلاً");
  });
});
