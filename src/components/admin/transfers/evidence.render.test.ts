import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement as h, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { BankList } from "@/components/admin/transfers/BankList";
import { BatchDetail } from "@/components/admin/transfers/BatchDetail";
import BatchLog from "@/components/admin/transfers/BatchLog";
import TransferBatches from "@/components/admin/transfers/TransferBatches";
import { HandoverSlips } from "@/components/org/transfers/HandoverSlips";
import { LocaleProvider, type Locale } from "@/lib/locale";
import type { BatchScreen, OrgBatch, OrgRow } from "@/lib/transfers";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", async (real) => ({
  ...(await real<object>()),
  Link: ({ to, children }: { to: string; children: ReactNode }) => h("a", { href: to }, children),
}));

/** ما يحتاجه المحاسب ليراجع تحويلاً: الفرق عن السعر، ومن عمل كلّ خطوةٍ باسمه، وما عاد من المال. */
const page = (node: ReactNode, cache: [unknown[], unknown][] = [], locale: Locale = "ar") => {
  const client = new QueryClient();
  for (const [key, data] of cache) client.setQueryData(key, { ok: true, data });
  return renderToString(
    h(QueryClientProvider, { client }, h(LocaleProvider, { locale, children: node })),
  )
    .replace(/<!-- -->|<wbr\/>/g, "")
    .replace(/[\u2066-\u2069\u200e\u200f]/g, "");
};
const words = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

const NO = {
  prepare: false,
  submit: false,
  cancel: false,
  return: false,
  authorise: false,
  record: false,
  record_reason: false,
  not_sent: false,
  propose_return: false,
  accept_received: false,
  confirm: false,
};
const step = (s: BatchScreen["steps"][number]["step"], day: number, who: string) => ({
  step: s,
  at: `2026-12-0${day}T08:00:00Z`,
  mine: false,
  who,
});
const batch: BatchScreen = {
  batch: {
    id: "b1",
    batch_no: "TB-000005",
    country: "SN",
    org_id: "o1",
    org: "دار الأمل",
    currency: "USD",
    month: "2026-11",
    status: "recorded",
    total: 225,
    fee_total: 6,
    fee_policy: "wamy_bears",
    hash: "h",
    transferred_on: "2026-12-04",
    received_on: "2026-12-05",
    received_amount: 124000,
    received_currency: "XOF",
    received_state: "accepted",
    received_rate: 551.111111,
    platform_rate: 610,
    platform_rate_on: "2026-12-05",
    rate_doubt: "far",
    rate_tolerance: 0.03,
    closed_at: "2026-12-08T08:00:00Z",
    bank_account_ref: "دار الأمل ••1234",
    bank_ref: "SWIFT-77",
  },
  lines: [
    {
      id: "l1",
      line_no: 1,
      child: "أمينة",
      month: "2026-11",
      paid: 225,
      refunded: 0,
      fee: 6,
      sent: 225,
      resent: false,
      moved: null,
      moved_said: false,
      row: {
        id: "d1",
        status: "delivered",
        handed_on: "2026-12-06",
        handed_amount: 124000,
        handed_currency: "XOF",
        due: 124000,
        step: "done",
        ask: null,
        ask_currency: "XOF",
        short: false,
        problem: null,
        waiting_reason: null,
        slip: true,
        returned_on: null,
        came: null,
        return_pending: false,
      },
    },
  ],
  excluded: [],
  account: {
    undistributed: 0,
    waiting: 0,
    open_rows: 0,
    before_gap: null,
    leftover: null,
    back: null,
  },
  returns: [],
  ready_left_out: 0,
  changed: 0,
  corrections: [],
  can: NO,
  steps: [
    step("prepared", 1, "دينا الهاشمي · d•••@e2e.invalid"),
    step("submitted", 1, "دينا الهاشمي · d•••@e2e.invalid"),
    step("authorised", 2, "سلمى نور · s•••@e2e.invalid"),
    step("recorded", 4, "سلمى نور · s•••@e2e.invalid"),
    { step: "received", at: "2026-12-05T08:00:00Z", mine: false },
  ],
  why: { submit: null, authorise: null, record: null, confirm: null },
  expected: 225,
  not_sent: null,
  accepted: {
    at: "2026-12-05T10:00:00Z",
    mine: false,
    who: "رنا فهد · r•••@e2e.invalid",
    reason: "طابق إشعار البنك",
  },
  named: { prepare: [], approve: [], confirm: [] },
  rate_by: "رنا فهد · r•••@e2e.invalid",
  refs: { l1: { code: "SN-0007", confirmed_by: "هدى علي · h•••@e2e.invalid", seen: true } },
};

describe("شاشة التحويل", () => {
  const show = (over: Partial<BatchScreen>, locale: Locale = "ar") =>
    words(
      page(
        h(BatchDetail, { id: "b1", onBack: () => {}, onOpen: () => {} }),
        [[["transfer-batch", "b1"], { ...batch, ...over }]],
        locale,
      ),
    );

  it("ما نقص عن سعر المنصّة يُقال بالعملتين ونسبته، ولو اكتمل التحويل", () => {
    const ar = show({});
    expect(ar).toMatch(/أقلّ بـ\S*\s*13,250.*21\.72.*9\.7%/);
    expect(ar).toContain("137,250");
    const en = show({}, "en");
    expect(en).toMatch(/13,250.* less, which is .*21\.72 \(9\.7%\)/);
  });

  it("من عمل كلّ خطوةٍ باسمه ومعه بريده المقنّع، ومن أكّد، ومن كتب السعر، ومن قبل", () => {
    const text = show({});
    for (const name of ["دينا الهاشمي", "سلمى نور", "هدى علي", "رنا فهد"])
      expect(text).toContain(name);
    expect(text).toMatch(/سلمى نور\s+s•••@e2e\.invalid/);
  });

  it("ما سُلّم ورُدّت صورته لا يُعرض أن يُسجَّل عائداً، وما قالت الجهة إنه لم يُسلَّم يُعرض", () => {
    const line = (row: object) =>
      show({
        batch: { ...batch.batch, closed_at: null },
        can: { ...NO, propose_return: true },
        lines: batch.lines.map((l) => ({
          ...l,
          row: { ...l.row!, status: "transferred" as const, handed_on: null, ...row },
        })),
      });
    expect(line({ step: "absent", ask: 124000, problem: "family_unreachable" })).toContain(
      "سجّل أن المال عاد",
    );
    expect(line({ step: "photo", ask: 124000, slip_refused: "التوقيع لا يُقرأ" })).not.toContain(
      "سجّل أن المال عاد",
    );
  });

  it("الورقة تُطبع بعد الإغلاق أيضاً، وفيها ما في إشعار البنك ومن نفّذه", () => {
    expect(
      page(h(BatchDetail, { id: "b1", onBack: () => {}, onOpen: () => {} }), [
        [["transfer-batch", "b1"], batch],
      ]),
    ).toContain("data-print-bank");
    const paper = words(page(h(BankList, { screen: batch })));
    expect(paper).toContain("SWIFT-77");
    expect(paper).toContain("سلمى نور");
    expect(paper).not.toContain("أمينة");
  });

  it("السجلّ يقول الخطوة ومن عملها وبكم، ولا يعرض رمزاً لا يعرفه", () => {
    const text = words(
      page(h(BatchLog, { id: "b1" }), [
        [
          ["transfer-batch", "b1", "log"],
          [
            {
              id: 1,
              at: "2026-12-06T08:00:00Z",
              action: "return_propose",
              who: "سلمى نور · s•••@e2e.invalid",
              line_no: 1,
              reason: "غادر الطفل",
              problem: null,
              amount: 45,
              currency: "USD",
              on: "2026-12-06",
              bank_ref: "RET-1",
              for: null,
            },
            { id: 2, at: "2026-12-06T09:00:00Z", action: "weird_step", who: null, line_no: null },
          ].map((r) => ({ reason: null, problem: null, amount: null, currency: null, ...r })),
        ],
      ]),
    );
    expect(text).toMatch(/سجّل أن المال عاد.*السطر 1.*45\.00/);
    expect(text).toContain("سلمى نور");
    expect(text).toContain("RET-1");
    expect(text).toContain("خطوةٌ أخرى");
    expect(text).not.toContain("weird_step");
  });
});

describe("قائمة التحويلات", () => {
  const summary = {
    id: "b9",
    batch_no: "TB-000009",
    org_id: "o1",
    org: "دار الأمل",
    currency: "USD",
    month: "2026-11",
    status: "recorded",
    total: 45,
    lines: 1,
    waiting: 0,
    waiting_family: 0,
    delivered: 0,
    transferred_on: "2026-12-04",
    days: 4,
    received: true,
    closed: true,
    returned: 1,
    arrived_short: false,
    back: [{ kind: "return", currency: "USD", sum: 45 }],
  };
  const board = (over: object) =>
    words(
      page(h(TransferBatches, { team: [{ code: "SN", role: "supervisor" }] }), [
        [["transfers", "turns"], []],
        [
          ["transfers", "board", "SN"],
          {
            board: {
              country: "SN",
              admin: true,
              orgs: [
                {
                  org_id: "o1",
                  org: "دار الأمل",
                  fee_policy: "wamy_bears",
                  start_month: "2026-11",
                  can_prepare: false,
                  can_import: false,
                },
              ],
              batches: [{ ...summary, ...over }],
              coverage: [
                {
                  org_id: "o1",
                  currency: "USD",
                  sent: 2,
                  open: 0,
                  ready: 3,
                  out: 1,
                  sums: { sent: 90, open: 0, ready: 135.5, out: 45 },
                },
              ],
              no_setting: 0,
            },
            setup: { officer: true, settings: [] },
          },
        ],
      ]),
    );

  it("المكتمل الذي عاد ماله لا يُقرأ كأنه وصل", () => {
    expect(board({})).toMatch(/عاد منها\s*45\.00/);
    expect(board({ back: [], arrived_short: true })).toContain("وصل المبلغ ناقصاً");
    expect(board({ back: [] })).not.toContain("عاد منها");
  });

  it("الجاهز والمحوَّل بمبالغها لا بعددها وحده", () => {
    expect(board({})).toMatch(/135\.50/);
    expect(board({})).toMatch(/90\.00/);
  });
});

describe("الإيصال المطبوع", () => {
  const row = {
    id: "r1",
    line_no: 3,
    month: "2026-11",
    handed_on: null,
    child: "أمينة",
    step: "hand",
    ask: 30500,
  } as OrgRow;
  const of = (over: Partial<OrgBatch>, r: Partial<OrgRow> = {}) =>
    words(
      page(
        h(HandoverSlips, {
          batch: { batch_no: "TB-000009", received_currency: "XOF", ...over } as OrgBatch,
          rows: [{ ...row, ...r }],
        }),
      ),
    );

  it("يحمل المبلغ الذي يوقّع عليه، ومكان اسم المستلم وصلته، بلا اسم الطفل", () => {
    const text = of({});
    expect(text).toMatch(/استلمتُ .*30,500.* كاملاً/);
    expect(text).toContain("اسم المستلم وصلته بالطفل");
    expect(text).not.toContain("أمينة");
    expect(text).not.toContain("المبلغ والعملة");
  });

  it("وقبل أن يُعرف المستحقّ يبقى مكانه يُكتب باليد", () => {
    expect(of({}, { step: "arrive", ask: null })).toContain("المبلغ والعملة");
  });
});
