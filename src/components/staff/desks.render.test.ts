import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { fits, GROUPS } from "@/components/admin/transfers/setting-people";
import { WorkspacesBoard } from "@/components/workspaces/WorkspacesBoard";
import type { AccountOverview, ProtectionBoard } from "@/lib/staff-duties";
import { riyadhToday } from "@/lib/transfers";

import { AccountDesk } from "./AccountDesk";
import { ProtectionDesk } from "./ProtectionDesk";
import StaffDuties from "./StaffDuties";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", async (real) => ({
  ...(await real<object>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) =>
    createElement("a", { href: to }, children),
}));

/** القشرة تقرأ المسار والدور؛ هنا محتوى الشاشة وحده. */
vi.mock("@/components/DashboardShell", () => ({
  DashboardShell: ({ children }: { children: ReactNode }) => createElement("main", null, children),
}));

const id = (n: number) => `99000000-0000-4000-8000-00000000000${n}`;
const html = (C: ComponentType, cache: [unknown[], unknown][]) => {
  const client = new QueryClient();
  for (const [key, data] of cache) client.setQueryData(key, data);
  return renderToString(createElement(QueryClientProvider, { client }, createElement(C)))
    .replace(/<!-- -->/g, "")
    .replace(/[\u2066-\u2069]/g, "");
};
const words = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const buttons = (s: string) =>
  [...s.matchAll(/<button[\s\S]*?<\/button>/g)].map((m) => words(m[0]).trim()).join(" | ");
const month = riyadhToday().slice(0, 7);

const overview: AccountOverview = {
  month,
  payments: [
    {
      id: id(1),
      ref: "WK-1001",
      provider_ref: "tran_1",
      file: "F-0A1B2C3D4E",
      paid_on: `${month}-01`,
      currency: "SAR",
      paid: 250,
      refunded: 0,
      state: "succeeded",
      fee: null,
      net: null,
      settled_on: null,
      by_bank: false,
    },
  ],
  payments_count: 1,
  unmatched: 1,
  totals: [{ currency: "SAR", paid: 250, refunded: 0, fee: 0, net: 0 }],
  orgs: [
    {
      org_id: id(2),
      org: "دار الرجاء",
      country: "LK",
      currency: "SAR",
      can_prepare: false,
      ready: 0,
      ready_sum: 0,
      unmatched: 1,
      held: 2,
    },
  ],
  batches: [],
  refunds: [
    {
      id: id(3),
      ref: "WK-1002",
      file: "F-1111111111",
      currency: "SAR",
      due: 250,
      paid_on: `${month}-01`,
      own: true,
      recorded: null,
    },
  ],
};

describe("شاشة المحاسب", () => {
  const out = html(AccountDesk, [
    [["accountant", "overview", month], { ok: true, data: overview }],
  ]);
  const text = words(out);

  it("الطفل برقمه المحاسبيّ، والموقوف بلا سبب", () => {
    expect(text).toContain("F-0A1B2C3D4E");
    expect(text).toContain("موقوف");
    expect(text).not.toMatch(/حماية|بلاغ/);
  });

  it("من لم يُسمَّ مجهِّزاً يعرف السبب ولا يجد زرّ التجهيز", () => {
    expect(text).toContain("لم تُسمَّ مجهِّزاً لهذه الجهة");
    expect(buttons(out)).not.toContain("جهّز الدفعة");
  });

  it("لا يسجّل استرداد دفعته هو، ولا زرّ اعتمادٍ في الشاشة", () => {
    expect(text).toContain("دفعتك أنت، ويسجّلها غيرك");
    expect(buttons(out)).toContain("نزّل ملفّ الشهر");
    expect(buttons(out)).not.toMatch(/سجّل الاسترداد|اعتمد|أكّد/);
  });
});

describe("شاشة مسؤول الحماية", () => {
  const board: ProtectionBoard = {
    reports: [
      {
        id: id(4),
        ref: "SG-ABC234",
        stage: "new",
        at: "2026-12-28T10:00:00Z",
        due: "2026-12-29T10:00:00Z",
        late: false,
        file: null,
      },
    ],
    frozen: [],
  };
  it("القائمة بالمرجع والمرحلة، بلا مالٍ ولا كافل", () => {
    const text = words(
      html(ProtectionDesk, [[["protection", "board"], { ok: true, data: board }]]),
    );
    expect(text).toContain("SG-ABC234");
    expect(text).not.toMatch(/SAR|ر\.س|بيانات الكافل/);
  });
});

describe("لوحة التكليف عند المدير", () => {
  const holders = [
    {
      who: "هند سالم",
      email: "h•••@e2e.invalid",
      duty: "accountant",
      since: "2026-12-01T00:00:00Z",
      by: "بدر علي",
      active: true,
    },
  ];
  it("تعرض حامل الدور، وتغيب قبل تطبيق الهجرة", () => {
    const shown = html(StaffDuties, [
      [["staff-duties"], { ok: true, data: { holders, requests: [] } }],
    ]);
    expect(words(shown)).toContain("هند سالم");
    expect(
      html(StaffDuties, [
        [["staff-duties"], { ok: false, code: null, message: "", missing: true }],
      ]),
    ).toBe("");
  });
});

describe("بواباتي", () => {
  const ws = {
    sponsorships: 0,
    pledges: 0,
    guardian: false,
    care_org: false,
    supervisor: false,
    admin: false,
    offices: [],
    donor_entities: [],
    translator_locales: [],
  };
  const doors = (duty: string | null) =>
    html(WorkspacesBoard, [
      [["workspaces"], { workspaces: { ...ws, duty } }],
      [["my-country-access"], { ok: true, data: { countries: [] } }],
    ]);
  it("لكلّ دورٍ بابه وحده، ومن لا دور له لا يرى باباً", () => {
    expect(doors("protection")).toContain('href="/protection"');
    expect(doors("protection")).not.toContain('href="/accountant"');
    expect(doors("accountant")).toContain('href="/accountant"');
    expect(doors(null)).not.toMatch(/href="\/(protection|accountant)"/);
  });
  it("ولا يُدعى صاحب الدور إلى تسجيل جهةٍ ميدانية: التسجيل يوقف دوره", () => {
    expect(doors(null)).toContain('href="/org"');
    expect(doors("accountant")).not.toContain('href="/org"');
  });
});

describe("إعداد التحويل", () => {
  it("المحاسب يُختار مجهِّزاً في أيّ دولة، ولا يُعرض معتمِداً ولا مؤكِّداً", () => {
    const p = { role: "accountant", country: null } as const;
    expect(GROUPS.filter((g) => fits(g, p, "LK"))).toEqual(["preparers"]);
  });
  it("ومن كان قبله على حاله", () => {
    const of = (role: "admin" | "supervisor" | "data_entry", country: string | null) =>
      GROUPS.filter((g) => fits(g, { role, country }, "LK"));
    expect(of("admin", null)).toEqual([...GROUPS]);
    expect(of("supervisor", "LK")).toEqual(["preparers", "confirmers"]);
    expect(of("data_entry", "LK")).toEqual(["preparers"]);
    expect(of("supervisor", "BD")).toEqual([]);
  });
});
