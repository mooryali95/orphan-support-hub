import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TicketOfficers } from "@/components/admin/contact-center/TicketQueue";
import { TransferHolds } from "@/components/admin/transfers/TransferHolds";
import { TransferSettings } from "@/components/admin/transfers/TransferSettings";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@tanstack/react-router", async (real) => ({
  ...(await real<object>()),
  Link: ({ to, className, children }: { to: string; className?: string; children: ReactNode }) =>
    createElement("a", { href: to, className }, children),
}));

/** ما يقرؤه المدير وهو يسمّي ويعتمد ويرفع حجزاً: أسماءٌ ورموز، لا حرفٌ من بريد ولا معرّف حساب. */
const id = (n: number) => `99000000-0000-4000-8000-00000000000${n}`;
const html = <P extends object>(C: ComponentType<P>, props: P, cache: [string[], unknown][]) => {
  const client = new QueryClient();
  for (const [key, data] of cache) client.setQueryData(key, { ok: true, data });
  const out = renderToString(
    createElement(QueryClientProvider, { client }, createElement(C, props)),
  );
  return out.replace(/<!-- -->/g, "").replace(/[\u2066-\u2069]/g, "");
};
const words = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("المحجوز", () => {
  const hold = (n: number, over = {}) => ({
    id: id(n),
    scope: "child",
    org: "دار الرجاء",
    child: "خديجة",
    payment: null,
    reason: "review",
    note: null,
    lift: false,
    since: "2026-12-22T10:00:00Z",
    ...over,
  });
  const items = [hold(1), hold(2), hold(3, { scope: "org", child: null })];
  const text = words(
    html(TransferHolds, { country: "LK", orgs: [] }, [
      [
        ["transfers", "holds", "LK"],
        { officer: false, items, codes: { [id(1)]: "LK-0101", [id(2)]: "LK-0202" } },
      ],
    ]),
  );

  it("طفلان باسمٍ واحد يُفرَّق بينهما برمز الملفّ، والجهة بلا رمز", () => {
    expect(text).toMatch(/خديجة\s+· LK-0101/);
    expect(text).toMatch(/خديجة\s+· LK-0202/);
    expect(text.match(/LK-\d{4}/g)).toHaveLength(2);
  });
});

describe("أشخاص الإعداد", () => {
  const who = (n: number, email: string) => ({ id: id(n), email, factor: true });
  const view = {
    officer: true,
    settings: [
      {
        id: id(7),
        country: "LK",
        org_id: id(8),
        org: "دار الرجاء",
        fee_policy: "wamy_bears",
        bank_account_ref: "مستفيد 1",
        start_month: "2026-11",
        unbatched_days: 35,
        status: "proposed",
        preparers: [who(1, "d•••@e2e.invalid")],
        approvers: [who(2, "c•••@e2e.invalid")],
        confirmers: [who(3, "e•••@e2e.invalid")],
        proposed_by: "a•••@e2e.invalid",
        proposed_at: "2026-12-22T10:00:00Z",
        reason: "أوّل جهة",
        decided_by: null,
        decided_at: null,
        decide_reason: null,
        mine: false,
      },
    ],
    orgs: [],
    people: [],
    names: { [id(1)]: "دينا الهاشمي", [id(2)]: "سلمى نور" },
    proposers: { [id(7)]: "أمل صالح" },
  };
  const text = words(
    html(TransferSettings, { country: "LK" }, [[["transfers", "settings"], view]]),
  );

  it("من يعتمد يقرأ الاسم ومعه البريد المقنّع، ومن اقترح", () => {
    expect(text).toMatch(/دينا الهاشمي\s+d•••\s*@e2e\.invalid/);
    expect(text).toMatch(/سلمى نور\s+c•••\s*@e2e\.invalid/);
    expect(text).toContain("أمل صالح a•••@e2e.invalid");
  });

  it("ومن لا اسم له يبقى بريده المقنّع وحده", () => {
    expect(text).toMatch(/e•••\s*@e2e\.invalid/);
    expect(text).not.toContain("undefined");
  });
});

describe("تكليف مسؤول الحماية", () => {
  const out = html(TicketOfficers, {}, [
    [
      ["cc-sg-officers"],
      [
        {
          user_id: id(1),
          email_masked: "h•••@e2e.invalid",
          granted_at: "2026-12-01T00:00:00Z",
          active: true,
          me: false,
        },
      ],
    ],
    [
      ["cc-sg-officers", "candidates"],
      {
        people: [
          { user_id: id(2), name: "بدر علي", email_masked: "b•••@e2e.invalid" },
          { user_id: id(3), name: null, email_masked: "k•••@e2e.invalid" },
        ],
        no_factor: 2,
        names: { [id(1)]: "هند سالم" },
        requests: [],
        active: 1,
      },
    ],
  ]);

  it("يُختار بالاسم من قائمة، ولا يُكتب معرّف حسابٍ ولا يُقرأ", () => {
    const text = words(out);
    expect(text).toContain("بدر علي (b•••@e2e.invalid)");
    expect(text).toContain("k•••@e2e.invalid");
    expect(text).toMatch(/هند سالم\s+h•••@e2e\.invalid/);
    expect(text).toContain("مديران لا يظهران هنا");
    expect(text).not.toMatch(/معرّف|[0-9a-f]{8}-/);
    expect(out).not.toMatch(/<input[^>]*dir="ltr"/);
    expect(out).toContain("<select");
  });

  it("مسؤولٌ واحد: يُطلب ثانٍ، ولا زرّ يسحب آخر من يقرأ البلاغات", () => {
    const text = words(out);
    expect(out).toContain("data-sg-few");
    expect(text).toContain("كلّف مديراً ثانياً");
    expect(text).toContain("آخر مسؤول، فلا يُسحب قبل أن يُكلَّف غيره.");
    expect(text).not.toContain("اطلب سحب تكليفه");
    expect(text).toContain("اطلب تكليفه");
  });

  it("الطلب يعتمده غيرُ طالبه وغيرُ المعنيّ به، والأسماء والسبب على الشاشة", () => {
    const officer = (n: number, me = false) => ({
      user_id: id(n),
      email_masked: `o${n}•••@e2e.invalid`,
      granted_at: "2026-12-01T00:00:00Z",
      active: true,
      me,
    });
    const ask = (n: number, over: object) => ({
      id: id(n),
      wants: true,
      reason: "يغطّي الغياب",
      at: "2026-12-20T00:00:00Z",
      subject: "بدر علي · b•••@e2e.invalid",
      by: "أمل صالح · a•••@e2e.invalid",
      mine: false,
      about_me: false,
      ...over,
    });
    const page = (over: object) =>
      html(TicketOfficers, {}, [
        [["cc-sg-officers"], [officer(1), officer(2, true)]],
        [
          ["cc-sg-officers", "candidates"],
          { people: [], no_factor: 0, names: {}, requests: [ask(5, over)], active: 2 },
        ],
      ]);
    const other = words(page({}));
    expect(other).toContain("تكليف بدر علي");
    expect(other).toContain("طلبه أمل صالح");
    expect(other).toContain("يغطّي الغياب");
    expect(other).toMatch(/اعتمد\s+ارفض/);
    expect(other).toContain("اطلب سحب تكليفه");
    expect(other).not.toContain("مسؤولٌ واحد لا يكفي");
    const mine = words(page({ mine: true, wants: false }));
    expect(mine).toContain("سحب تكليف بدر علي");
    expect(mine).toContain("اسحب الطلب");
    expect(mine).not.toMatch(/اعتمد\s+(ارفض|اسحب)/);
    const about = words(page({ about_me: true }));
    expect(about).toContain("هذا الطلب عنك، فيقرّره مديرٌ آخر.");
    expect(about).not.toMatch(/اعتمد\s|ارفض|اسحب الطلب/);
  });

  it("جلسةٌ بخطوةٍ واحدة يُقال لها ما يلزم ويُفتح لها بابه، ولا نموذج يُرفض", () => {
    const client = new QueryClient();
    client.setQueryData(["cc-sg-officers"], { ok: true, data: [] });
    client.setQueryData(["cc-sg-officers", "candidates"], { ok: false, error: "mfa_required" });
    const weak = renderToString(
      createElement(QueryClientProvider, { client }, createElement(TicketOfficers)),
    );
    expect(weak).toMatch(/role="alert".*الدخول بخطوتين.*<a href="\/account"/);
    expect(weak).not.toContain("<select");
    // على هاتفٍ ضيّق ينكسر سطر الباب داخل بطاقته، ولا يخرج منها بالإنجليزية.
    const door = weak.match(/<a href="\/account" class="([^"]*)"/)?.[1] ?? "";
    expect(door).toContain("whitespace-normal");
    expect(door).not.toContain("whitespace-nowrap");
  });
});
