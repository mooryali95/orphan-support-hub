import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ComponentType, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { refusalText, TRANSFER_CODES_COPY } from "@/components/admin/transfers/codes";
import TransferBatches from "@/components/admin/transfers/TransferBatches";
import { TransferHolds } from "@/components/admin/transfers/TransferHolds";
import { TransferSettings } from "@/components/admin/transfers/TransferSettings";
import type { Turn } from "@/lib/transfers";
import type { HoldItem } from "@/lib/transfers.functions";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));

/** ما لا يمضي بضغطةٍ يقول أين طريقه: وعدٌ بالرد، وأشهرُ من انتقل، ومعتمِدٌ واحد. */
const id = (n: number) => `99000000-0000-4000-8000-00000000000${n}`;
const html = <P extends object>(C: ComponentType<P>, props: P, cache: [string[], unknown][]) => {
  const client = new QueryClient();
  for (const [key, data] of cache) client.setQueryData(key, data);
  return renderToString(
    createElement(QueryClientProvider, { client }, createElement(C, props) as ReactElement),
  )
    .replace(/<!-- -->/g, "")
    .replace(/[\u2066-\u2069]/g, "");
};
const words = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("المحجوز لأن صاحبه وُعد بالرد", () => {
  const one = (over: Partial<HoldItem>) =>
    html(TransferHolds, { country: "LK", orgs: [] }, [
      [
        ["transfers", "holds", "LK"],
        {
          ok: true,
          data: {
            officer: false,
            items: [
              {
                id: id(1),
                scope: "payment",
                org: "دار الرجاء",
                child: "خديجة",
                payment: "WM-1",
                reason: "refund_due",
                note: null,
                lift: false,
                since: "2026-12-22T10:00:00Z",
                ...over,
              },
            ],
            codes: {},
          },
        },
      ],
    ]);

  it("لا زرّ يرفعه، وبابُه طلبُ القرار من جديد", () => {
    const out = one({ way: "ask" });
    expect(out).toContain('data-reason-step="ask-again"');
    expect(words(out)).toContain("اطلب قرار الشهر من جديد");
    expect(words(out)).not.toMatch(/ارفع الحجز|يرفعه مسؤول الحماية/);
  });

  it("والمبلغ الموعود على بطاقته، بسنتاته، ولا مبلغ حيث لا يُعرف", () => {
    const card = words(one({ way: "ask", amount: 30.5, currency: "USD" }));
    expect(card).toMatch(/وُعد صاحبها بردّها\s+·\s+[^·]*30\.50[^·]*·\s+منذ/);
    expect(one({ way: "refund_disputed", amount: null, currency: "USD" })).not.toContain(
      "data-hold-amount",
    );
  });

  it("والوعدُ يُقال مرّة: سطرُ النظام لا يعيد السبب، وسببُ غيره يُقرأ", () => {
    expect(words(one({ way: "ask", note: "يُردّ هذا المبلغ" }))).not.toContain("يُردّ هذا المبلغ");
    expect(words(one({ reason: "family", note: "سافرت الأسرة" }))).toContain("سافرت الأسرة");
  });

  it("وما سُئل عنه أو سُجّل خروجه يقول من ينتظر، ولا ينسبه إلى مسؤول الحماية", () => {
    const asked = words(one({ way: "already_asked" }));
    expect(asked).toContain("يجيبه في صندوق القرارات مديرٌ غير من وعد بالرد");
    const gone = words(one({ way: "refund_recorded" }));
    expect(gone).toContain("سُجّل ردّ هذا المبلغ من البنك إلى صاحبه");
    // خصمٌ أخذناه بالخطأ لا يُسأل عنه: طريقُه الردّ وحده. وما نازعه صاحبه يُنتظر حكمُه.
    const mistake = words(one({ way: "refund_only" }));
    expect(mistake).toContain("لا طريق له غير الرد");
    const disputed = words(one({ way: "refund_disputed" }));
    expect(disputed).toContain("انتظر جواب البنك");
    for (const text of [asked, gone, mistake, disputed])
      expect(text).not.toMatch(/ارفع الحجز|يرفعه مسؤول الحماية|اطلب قرار الشهر من جديد/);
  });

  it("وما سواه كما كان: زرّ الرفع، أو مسؤول الحماية", () => {
    expect(words(one({ lift: true, reason: "disputed" }))).toContain("ارفع الحجز");
    expect(words(one({ reason: "review" }))).toContain("يرفعه مسؤول الحماية");
  });
});

describe("أشهرُ من انتقل خطوةٌ تنتظر المدير", () => {
  const turn = (over: Partial<Turn>): Turn => ({
    id: id(8),
    batch_no: null,
    country: "LK",
    org: "دار الرجاء",
    currency: "USD",
    month: "2026-10",
    total: 80,
    turn: "moved",
    count: 2,
    ...over,
  });
  // عملتان لجهةٍ واحدة، وتحويلٌ لها معهما: ثلاث خطواتٍ لا تأكل واحدةٌ أختها.
  const out = html(TransferBatches, {}, [
    [["focus-countries"], ["LK"]],
    [
      ["transfers", "turns"],
      {
        ok: true,
        data: [
          turn({}),
          turn({ currency: "EUR", total: 30, count: 1 }),
          turn({ id: id(5), batch_no: "TB-000007", turn: "authorise", total: 250, count: 5 }),
        ],
      },
    ],
  ]);

  it("تقول ما يُطلب وكم دفعةً ومبلغَها بعملته، بلا رقم تحويل", () => {
    const rows = out
      .split("<li ")
      .slice(1)
      .map((x) => words(`<li ${x}`));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/قل أسُوّيت عند جهتها الأولى أم تُرسل.*دار الرجاء.*دفعتان.*80\.00/);
    expect(rows[1]).toMatch(/دفعةٌ واحدة.*30\.00/);
    for (const r of rows.slice(0, 2)) expect(r).not.toMatch(/TB-|null/);
    expect(rows[2]).toContain("TB-000007");
  });

  it("ولا مديرَ يستطيع أن يجيب: تقول إنّ مديراً جديداً يلزم، ولا زرّ يُفتح على رفض", () => {
    const none = html(TransferBatches, {}, [
      [["focus-countries"], ["LK"]],
      [["transfers", "turns"], { ok: true, data: [turn({ turn: "moved_nobody" })] }],
    ]);
    const row = none.split("<li ")[1]!.split("</li>")[0]!;
    expect(words(row)).toMatch(/كلّ مديرٍ يملك إحدى الجهتين.*يلزم مديرٌ جديد.*دار الرجاء.*دفعتان/);
    expect(row).not.toContain("<button");
    expect(out.split("<li ")[1]).toContain("<button");
  });
});

describe("معتمِدان لا واحد", () => {
  const who = (n: number) => ({ id: id(n), email: `p${n}•••@e2e.invalid`, factor: true });
  const setting = (status: string, approvers: number[]) =>
    html(TransferSettings, { country: "LK" }, [
      [
        ["transfers", "settings"],
        {
          ok: true,
          data: {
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
                status,
                preparers: [who(1)],
                approvers: approvers.map(who),
                confirmers: [who(3)],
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
            names: {},
            proposers: {},
          },
        },
      ],
    ]);

  it.each(["proposed", "active"])("إعدادٌ (%s) بمعتمِدٍ واحد يقول ما يقف به", (status) => {
    expect(setting(status, [2])).toContain("data-one-approver");
    expect(setting(status, [2, 4])).not.toContain("data-one-approver");
  });

  it("ومن رُدّ لأنه شارك يُقال له أين الطريق، باللغتين", () => {
    const ar = refusalText(TRANSFER_CODES_COPY.ar, "same_person").next;
    expect(ar).toMatch(/إعدادٌ جديد فيه اسمٌ ثانٍ.*يُلغى هذا التحويل.*يُجهَّز من جديد/);
    const en = refusalText(TRANSFER_CODES_COPY.en, "same_person").next;
    expect(en).toMatch(/new settings with a second name.*cancel this transfer.*prepare it again/i);
  });
});
