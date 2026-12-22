import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import { InKindImpactView } from "@/components/impact/InKindImpactView";
import type { MyPledge } from "@/lib/support.functions";
import { inKindFromPledges, type PledgeRow } from "@/lib/support-impact";

import { MyPledges } from "./MyPledges";

const { pledges, lang } = vi.hoisted(() => ({
  pledges: { list: [] as unknown[] },
  lang: { now: "ar" as "ar" | "en" },
}));
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<typeof import("@tanstack/react-start")>()),
  useServerFn: () => vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({ Link: "a" }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { pledges: pledges.list } }),
}));
vi.mock("@/lib/support.functions", () => ({ getMyPledges: vi.fn() }));
// a signed in donor on the real platform: no browser session to subscribe to here
vi.mock("@/lib/demo-mode", () => ({ useDemo: () => false, isDemoSession: () => false }));
vi.mock("@/lib/locale", async (original) => ({
  ...(await original<typeof import("@/lib/locale")>()),
  useCopy: (copy: Record<"ar" | "en", unknown>) => copy[lang.now],
  useLocale: () => lang.now,
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const paid: MyPledge = {
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  kind: "in_kind",
  target_type: "country",
  target: "سريلانكا",
  amount: 50,
  currency: "USD",
  status: "fulfilled",
  created_at: "2026-10-05T10:00:00Z",
  once: true,
  paid_at: "2026-10-05T10:00:00Z",
  deliveries: [],
};
const delivered: MyPledge["deliveries"] = [
  { stage: "delivered", at: "2026-11-03T10:00:00Z", documented: true, place: "سريلانكا" },
];

async function textOf(node: Parameters<typeof create>[0]) {
  let r: ReactTestRenderer | undefined;
  await act(async () => {
    r = create(node);
  });
  const walk = (n: unknown): string =>
    typeof n === "string"
      ? n
      : Array.isArray(n)
        ? n.map(walk).join("")
        : n && typeof n === "object"
          ? walk((n as { children: unknown }).children)
          : "";
  const out = walk(r!.toJSON()).replace(/[\u200e\u200f\u2066-\u2069]/g, "");
  await act(async () => r!.unmount());
  return out;
}
const view = (row: MyPledge) =>
  textOf(
    createElement(InKindImpactView, {
      items: inKindFromPledges([row as PledgeRow], new Date("2026-12-10T00:00:00Z")),
    }),
  );

describe("a one-off payment is called one-off", () => {
  it("reads «50 $ دفعة واحدة في 5 أكتوبر 2026», never monthly", async () => {
    lang.now = "ar";
    const text = await view(paid);
    expect(text.replace(/\s+/g, " ")).toMatch(/50 ?\$ دفعة واحدة في 5 أكتوبر 2026/);
    expect(text).not.toContain("كل شهر");
    expect(text).not.toContain("منذ");
    expect(text).toContain("مدفوع، ينتظر التجهيز");
    lang.now = "en";
    const en = await view(paid);
    expect(en).toMatch(/\$50, one payment on October 5, 2026/);
    expect(en).not.toContain("a month");
    expect(en).toContain("Paid, waiting for preparation");
  });

  it("a refund is said with what stays, and a full refund is not «cancelled»", async () => {
    const part = { ...paid, refunded_amount: 20 };
    pledges.list = [part];
    lang.now = "ar";
    expect(await view(part)).toMatch(/50\s?\$ دفعة واحدة.*رُدّ منها 20\s?\$، ويبقى 30\s?\$ دعماً/);
    expect(await textOf(createElement(MyPledges))).toMatch(
      /رُدّ منها 20\s?\$، ويبقى 30\s?\$ دعماً/,
    );
    lang.now = "en";
    expect(await view(part)).toContain("$20 refunded, $30 stays as support");
    expect(await textOf(createElement(MyPledges))).toContain("$20 refunded, $30 stays as support");
    lang.now = "ar";
    expect(await view({ ...paid, refunded_amount: 0 })).not.toContain("رُدّ");
    pledges.list = [{ ...paid, status: "cancelled", refunded_amount: 50 }];
    const all = await textOf(createElement(MyPledges));
    expect(all).toContain("رُدّت الدفعة");
    expect(all).not.toContain("أُلغي");
  });

  it("a disputed payment refunded in part is cancelled, and nothing is said to stay", async () => {
    pledges.list = [{ ...paid, status: "cancelled", refunded_amount: 10 }];
    lang.now = "ar";
    const ar = await textOf(createElement(MyPledges));
    expect(ar).toContain("أُلغي");
    expect(ar).toMatch(/رُدّ منها 10\s?\$/);
    expect(ar).not.toContain("ويبقى");
    lang.now = "en";
    const en = await textOf(createElement(MyPledges));
    expect(en).toContain("$10 refunded");
    expect(en).not.toContain("stays as support");
  });

  it("a monthly pledge keeps its own wording", async () => {
    lang.now = "ar";
    const { once: _once, paid_at: _paid, ...monthly } = paid;
    const text = await view({ ...monthly, status: "active" });
    expect(text).toContain("كل شهر");
    expect(text).toContain("سُجّل تعهّدك");
    expect(text).not.toContain("دفعة واحدة");
  });

  it("the list says «اكتمل» for no paid gift that is still waiting", async () => {
    lang.now = "ar";
    pledges.list = [paid];
    const waiting = await textOf(createElement(MyPledges));
    expect(waiting).toContain("مدفوع، ينتظر التجهيز");
    expect(waiting).not.toContain("اكتمل");
    pledges.list = [{ ...paid, deliveries: [{ ...delivered![0]!, stage: "preparing" }] }];
    expect(await textOf(createElement(MyPledges))).toContain("قيد التجهيز");
    pledges.list = [{ ...paid, deliveries: delivered }];
    expect(await textOf(createElement(MyPledges))).toContain("وصل · موثّق");
    pledges.list = [{ ...paid, once: false }];
    expect(await textOf(createElement(MyPledges))).toContain("اكتمل");
    pledges.list = [{ ...paid, status: "cancelled" }];
    expect(await textOf(createElement(MyPledges))).toContain("أُلغي");
  });
});
