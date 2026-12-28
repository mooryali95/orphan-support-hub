import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  addMoney,
  bankMoney,
  batchSteps,
  batchSums,
  checkSlip,
  heldCountry,
  heldHash,
  LOG_ACTIONS,
  nextAction,
  nextOrgRow,
  orgKept,
  orgMissing,
  orgProgress,
  lastHanded,
  orgRowState,
  photoState,
  rateGap,
  readMoney,
  recentMonths,
  riyadhToday,
  setupNeeds,
  shortRows,
  SLIP_MAX_BYTES,
  toHand,
  type BatchCan,
  type BatchLine,
  type BatchScreen,
  type LineRow,
  type OrgRow,
  type TransferBoard,
  type TransferReturn,
} from "@/lib/transfers";

/** ما تعرضه الشاشة من القاعدة: خطوةٌ واحدة في كلّ لحظة، وأرقامٌ تجتمع. */
const NO: BatchCan = {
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
const row = (over: Partial<LineRow> = {}): LineRow => ({
  id: "d1",
  status: "transferred",
  handed_on: null,
  handed_amount: null,
  handed_currency: null,
  due: 50,
  step: "hand",
  ask: 50,
  ask_currency: "USD",
  short: null,
  problem: null,
  waiting_reason: null,
  slip: false,
  returned_on: null,
  came: null,
  return_pending: false,
  ...over,
});
const back = (over: Partial<TransferReturn> = {}): TransferReturn => ({
  id: "r1",
  kind: "return",
  line_no: 1,
  amount: 50,
  currency: "USD",
  returned_on: "2026-12-06",
  bank_ref: "R",
  reason: "غادر الطفل",
  state: "proposed",
  mine: false,
  ready: true,
  ...over,
});
const line = (n: number, over: Partial<BatchLine> = {}): BatchLine => ({
  id: `l${n}`,
  line_no: n,
  child: `طفل ${n}`,
  month: "2026-11",
  paid: 50,
  refunded: 0,
  fee: 1.5,
  sent: 50,
  resent: false,
  moved: null,
  moved_said: false,
  row: null,
  ...over,
});
const screen = (
  over: Partial<Omit<BatchScreen, "batch" | "can" | "why">> & {
    batch?: Partial<BatchScreen["batch"]>;
    can?: Partial<BatchCan>;
    why?: Partial<BatchScreen["why"]>;
  } = {},
): BatchScreen => {
  const { batch, can, why, ...rest } = over;
  return {
    batch: {
      id: "b1",
      batch_no: "TB-000001",
      country: "LK",
      org_id: "o1",
      org: "دار الرحمة",
      currency: "USD",
      month: "2026-11",
      status: "draft",
      total: 100,
      fee_total: 3,
      fee_policy: "wamy_bears",
      hash: "h",
      transferred_on: null,
      received_on: null,
      received_amount: null,
      received_currency: null,
      received_state: null,
      received_rate: null,
      platform_rate: null,
      platform_rate_on: null,
      closed_at: null,
      ...batch,
    },
    lines: [line(1), line(2)],
    excluded: [],
    account: null,
    returns: [],
    ready_left_out: 0,
    changed: 0,
    corrections: [],
    can: { ...NO, ...can },
    steps: [{ step: "prepared", at: "2026-12-01T08:00:00Z", mine: false }],
    why: { submit: null, authorise: null, record: null, confirm: null, ...why },
    named: null,
    refs: {},
    expected: null,
    not_sent: null,
    accepted: null,
    ...rest,
  };
};

describe("أرقام القائمة تجتمع", () => {
  it("المدفوع ناقص المحجوز والمردود والرسوم يساوي المجموع", () => {
    const s = screen({
      batch: { fee_policy: "deducted", total: 91.7 },
      lines: [
        line(1, { paid: 50, refunded: 5.3, fee: 1.5, sent: 43.2 }),
        line(2, { paid: 50, fee: 1.5, sent: 48.5 }),
      ],
      excluded: [{ child: "طفل 3", month: "2026-11", paid: 50, code: "not_settled" }],
    });
    expect(batchSums(s)).toMatchObject({
      paid: 150,
      held: 50,
      heldCount: 1,
      heldKnown: true,
      refunded: 5.3,
      fee: 3,
      feeBorne: 0,
      total: 91.7,
      adds: true,
    });
  });

  it("رسمٌ تتحمّله الندوة يُعرض ولا يُخصم", () => {
    expect(batchSums(screen())).toMatchObject({ fee: 0, feeBorne: 3, total: 100, adds: true });
  });

  it("فريق الدولة يعرف عدد المحجوز لا مبلغه، والمجموع يبقى صحيحاً", () => {
    const s = screen({ excluded: [{ child: "طفل 3", month: "2026-11" }] });
    expect(batchSums(s)).toMatchObject({ paid: 100, heldCount: 1, heldKnown: false, adds: true });
  });

  it("يقول إنها لا تجتمع حين لا تجتمع", () => {
    expect(batchSums(screen({ batch: { total: 99.99 } })).adds).toBe(false);
  });

  it("الجمع بالسنت: عشرة أعشارٍ واحدٌ صحيح", () => {
    expect(addMoney(Array.from({ length: 10 }, () => 0.1))).toBe(1);
    expect(addMoney([0.1, 0.2, null, "0.30"])).toBe(0.6);
  });
});

describe("ما وصل بعملةٍ أخرى يُقاس على سعر المنصّة", () => {
  const got = (amount: number, over: Partial<BatchScreen["batch"]> = {}) =>
    rateGap(
      screen({
        batch: {
          status: "recorded",
          total: 225,
          received_amount: amount,
          received_currency: "XOF",
          platform_rate: 610,
          ...over,
        },
      }),
    );

  it("124,000 بدل 137,250: ينقصها 13,250، أي 21.72 دولاراً و9.7 في المئة", () => {
    expect(got(124000)).toMatchObject({
      should: 137250,
      platform: 610,
      diff: -13250,
      diffSent: -21.72,
      percent: -9.7,
    });
    expect(got(124000)?.rate).toBeCloseTo(551.11, 2);
  });

  it("وما زاد موجبٌ، وما طابق صفر", () => {
    expect(got(140000)).toMatchObject({ diff: 2750, percent: 2 });
    expect(got(137250)?.diff).toBe(0);
  });

  it("المتوقّع ما أُرسل ناقصاً ما أعاده البنك في الطريق", () => {
    const s = screen({
      batch: { total: 225, received_amount: 61000, received_currency: "XOF", platform_rate: 610 },
      expected: 100,
    });
    expect(rateGap(s)).toMatchObject({ should: 61000, diff: 0 });
  });

  it("لا حكم بلا سعر، ولا على العملة نفسها، ولا قبل أن يصل", () => {
    expect(got(124000, { platform_rate: null })).toBeNull();
    expect(got(225, { received_currency: "USD" })).toBeNull();
    expect(got(0, { received_amount: null })).toBeNull();
  });
});

describe("خطوةٌ واحدة في كلّ لحظة", () => {
  const part = { handed_on: "2026-12-05", handed_amount: 20, more: 25, rest: "stuck" } as const;
  const done = { status: "delivered", step: "done" } as const;
  const absent = { step: "absent", problem: "family_unreachable" } as const;
  const money = (amount: number, currency = "USD") => ({
    undistributed: amount,
    leftover: amount,
    waiting: 0,
    open_rows: 0,
    before_gap: 0,
    back: amount > 0 ? { amount, currency } : null,
  });
  const recorded = { status: "recorded", transferred_on: "2026-12-02" } as const;
  const steps = (n: number): BatchScreen["steps"] =>
    (["prepared", "submitted", "authorised", "recorded", "received"] as const)
      .slice(0, n)
      .map((step, i) => ({ step, at: `2026-12-0${i + 1}T08:00:00Z`, mine: i === 2 }));

  it.each([
    ["جهّزها ويرسلها", { can: { submit: true } }, { action: "submit" }],
    ["تغيّرت قبل الإرسال", { can: { submit: true }, changed: 2 }, { action: "refresh", count: 2 }],
    [
      "دفعةٌ صارت جاهزة ولم تدخل",
      { can: { submit: true }, ready_left_out: 1 },
      { action: "refresh", count: 1 },
    ],
    ["غيره يرسلها", { why: { submit: "not_named" } }, { action: "wait_submit", why: "not_named" }],
    ["تغيّر الإعداد", { why: { submit: "settings_changed" } }, { action: "settings_changed" }],
    [
      "يعتمدها",
      { batch: { status: "submitted" }, can: { authorise: true, return: true } },
      { action: "authorise" },
    ],
    [
      "تغيّرت بعد الإرسال",
      { batch: { status: "submitted" }, can: { authorise: true, return: true }, changed: 1 },
      { action: "send_back", count: 1 },
    ],
    // `can.authorise` لا يعرف من أدخل كشف المزوّد؛ `why` يعرف، فلا زرّ ينتهي برفض.
    [
      "أدخل كشفها فلا يعتمد",
      {
        batch: { status: "submitted" },
        can: { authorise: true },
        why: { authorise: "same_person" },
      },
      { action: "wait_authorise", why: "same_person" },
    ],
    ["يسجّلها", { batch: { status: "authorised" }, can: { record: true } }, { action: "record" }],
    [
      "يسجّلها من اعتمد",
      { batch: { status: "authorised" }, why: { record: "other_approver" } },
      { action: "wait_record", why: "other_approver" },
    ],
    [
      "لم تصل",
      { batch: recorded, lines: [line(1, { row: row({ step: "arrive" }) })] },
      { action: "wait_received" },
    ],
    [
      "وصلت ولم تُسلَّم",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        lines: [line(1, { row: row() }), line(2, { row: row(done) })],
      },
      { action: "wait_handover", count: 1 },
    ],
    [
      "سُلّم صفٌّ وتعذّر آخر: الإيصال أوّلاً",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { confirm: true },
        lines: [
          line(1, { row: row({ step: "check", handed_on: "2026-12-05", handed_amount: 50 }) }),
          line(2, { row: row(absent) }),
        ],
      },
      { action: "confirm", count: 1 },
    ],
    [
      "ثم الأسرة بخطوتها: لا إيصال يُفتح",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { confirm: true },
        lines: [line(1, { row: row(done) }), line(2, { row: row(absent) })],
      },
      { action: "absent" },
    ],
    [
      "وغيره يراها تنتظر قراراً، لا تأكيدَ إيصال",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { propose_return: true },
        why: { confirm: "not_named" },
        lines: [line(1, { row: row({ ...part, ...absent, status: "delivered" }) })],
      },
      { action: "wait_absent", why: "not_named" },
    ],
    [
      "رُدّت صورةُ من أخذ بعض نصيبه: الجهة تصوّر غيرها، ولا يُدعى المؤكِّد",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { confirm: true },
        lines: [
          line(1, {
            row: row({ step: "photo", rest: "stuck", problem: "other", slip_refused: "لا يُقرأ" }),
          }),
        ],
      },
      { action: "wait_handover", count: 1 },
    ],
    [
      "عاد بعضُ باقيه: ما بقي للمعتمِد لا للمؤكِّد",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { propose_return: true, confirm: true },
        lines: [line(1, { row: row({ ...part, step: "gap", ask: 1, status: "delivered" }) })],
      },
      { action: "shortfall", count: 1 },
    ],
    [
      "سُلّم أقلّ من المستحقّ: تكمله الجهة، فلا يُدعى المؤكِّد",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { confirm: true },
        lines: [line(1, { row: row({ handed_on: "2026-12-05", handed_amount: 40, short: true }) })],
      },
      { action: "wait_handover", count: 1 },
    ],
    [
      "سُلّم بعضه وقيل إن الباقي تعذّر: يُؤكَّد ما سُلّم، ثم يُقبل انتظار الباقي",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { confirm: true },
        lines: [
          line(1, { row: row({ ...part, step: "check" }) }),
          line(2, { row: row({ ...part, step: "absent", status: "delivered" }) }),
        ],
      },
      { action: "confirm", count: 1 },
    ],
    [
      "ومن تُنتظر بباقيها لا تنتظر أحداً هنا",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { confirm: true },
        lines: [
          line(1, { row: row({ ...part, status: "delivered", step: "waits", rest: "waiting" }) }),
          line(2, { row: row() }),
        ],
      },
      { action: "wait_handover", count: 1 },
    ],
    [
      "مالٌ عائد اقترحه غيره يسبق الصفوف",
      {
        batch: recorded,
        can: { confirm: true },
        lines: [line(1, { row: row({ step: "decide", return_pending: true }) })],
        returns: [back()],
      },
      { action: "decide_return", count: 1 },
    ],
    [
      "استقرّ كلّ صفّ وبقي مال",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { propose_return: true },
        lines: [line(1, { row: row(done) })],
        account: money(5),
      },
      { action: "remainder" },
    ],
    ["اكتمل", { batch: { ...recorded, closed_at: "2026-12-09T00:00:00Z" } }, { action: "closed" }],
    ["أُلغي", { batch: { status: "cancelled" } }, { action: "cancelled" }],
  ] as const)("%s", (_name, over, want) => {
    expect(nextAction(screen(over as unknown as Parameters<typeof screen>[0]))).toMatchObject(want);
  });

  // المبلغ الواصل: `unverified` بعملةٍ أخرى على غير سعر المنصّة، و`short` بعملته وأقلّ ممّا أُرسل.
  const far = {
    ...recorded,
    received_on: "2026-12-04",
    received_currency: "LKR",
    received_state: "unverified",
  } as const;
  const less = { ...far, received_currency: "USD", received_state: "short" } as const;
  const handed = row({ step: "accept", handed_on: "2026-12-05", handed_amount: 500 });
  const settled = [line(1, { row: row(done) })];
  it.each([
    [
      "وصل على غير سعره: يقبله من لم يشارك",
      { batch: far, can: { accept_received: true }, lines: [line(1, { row: handed })] },
      { action: "accept" },
    ],
    [
      "والمؤكِّد لا يُدعى إلى ما سيُرفض",
      { batch: far, can: { confirm: true }, lines: [line(1, { row: handed })] },
      { action: "wait_accept" },
    ],
    [
      "لكنّ أسرةً تعذّر الوصول إليها يُحسم انتظارها",
      {
        batch: far,
        can: { confirm: true },
        lines: [line(1, { row: row(absent) })],
      },
      { action: "absent" },
    ],
    [
      "وعائدٌ محسوبٌ من المبلغ نفسه ينتظر قبوله",
      { batch: far, can: { confirm: true }, returns: [back({ currency: "LKR", ready: false })] },
      { action: "wait_accept" },
    ],
    [
      "وما عاد قبل أن يصل الجهة لا ينتظره",
      { batch: far, can: { confirm: true }, returns: [back()] },
      { action: "decide_return", count: 1 },
    ],
    [
      // نصيبُ كلّ أسرةٍ صار أقلّ ممّا أُرسل: ما سُلّم كاملاً أكثر من نصيبه، فينتظر من يقبل المبلغ.
      "وصل ناقصاً بعملته: لا يُؤكَّد تسليمٌ حتى يُقبل",
      { batch: less, can: { confirm: true }, lines: [line(1, { row: handed })] },
      { action: "wait_accept" },
    ],
    [
      "وتسليمٌ لم يُكتب بعد لا يؤخّر القبول",
      { batch: less, can: { accept_received: true }, lines: [line(1, { row: row() })] },
      { action: "accept" },
    ],
    [
      "نقصٌ لن يعود لا يُقرّ قبل أن يُقبل ما وصل",
      {
        batch: less,
        can: { confirm: true },
        returns: [back({ kind: "shortfall", bank_ref: null, amount: 5, ready: false })],
      },
      { action: "wait_accept" },
    ],
    [
      "إلا نقصَ ما عاد قبل أن يصل: لا علاقة له بما وصل، والخادم يقبل قراره",
      {
        batch: less,
        can: { confirm: true },
        returns: [back({ kind: "shortfall", bank_ref: null, amount: 10 })],
      },
      { action: "decide_shortfall", count: 1 },
    ],
    [
      "لم يصل من نصيب أسرةٍ شيء: لا تُنتظر، ويُقترح نقصها",
      {
        batch: { ...less, received_state: "accepted" },
        can: { propose_return: true },
        lines: [line(1, { row: row({ due: 0, step: "empty", ask: 0 }) }), line(2, { row: row() })],
      },
      { action: "shortfall", count: 1 },
    ],
    [
      "لم يعد الطفل عند الجهة: يُدعى من يسجّل ما عاد من نصيبه، والبقيّةُ تُسلَّم",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { propose_return: true },
        lines: [
          line(1, { row: row({ step: "left", problem: "child_left" }) }),
          line(2, { row: row() }),
        ],
      },
      { action: "child_left", count: 1 },
    ],
    [
      "ومن أخذ بعض نصيبه ثم غادر كذلك، بعد أن يُؤكَّد ما أخذه",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { propose_return: true },
        lines: [
          line(1, {
            row: row({
              status: "delivered",
              step: "left",
              handed_on: "2026-12-05",
              problem: "child_left",
              rest: "stuck",
            }),
          }),
        ],
      },
      { action: "child_left", count: 1 },
    ],
    [
      "ولا يُدعى المؤكِّد إلى ما لا زرّ له فيه",
      {
        batch: { ...recorded, received_on: "2026-12-04" },
        can: { confirm: true },
        lines: [line(1, { row: row({ step: "left", problem: "child_left" }) })],
      },
      { action: "wait_remainder" },
    ],
    [
      "زاد نصيب أسرةٍ بعد أن أُكّد: يُنتظر باقيها",
      {
        batch: { ...less, received_state: "accepted" },
        can: { propose_return: true },
        lines: [line(1, { row: row({ status: "delivered", handed_on: "2026-12-05", more: 5 }) })],
        account: money(5),
      },
      { action: "wait_handover", count: 1 },
    ],
    [
      "ثم لا يُغلق حتى يُقبل",
      { batch: less, can: { propose_return: true }, lines: settled, account: money(0) },
      { action: "wait_accept" },
    ],
    [
      "عاد نصيبٌ ناقصاً: يُقترح نقصه",
      {
        batch: { ...recorded, received_on: "2026-12-04", received_currency: "USD" },
        can: { propose_return: true },
        lines: [line(1, { row: row({ status: "returned", step: "gap", ask: 5, came: 45 }) })],
        account: money(5),
      },
      { action: "shortfall", count: 1 },
    ],
    [
      "عاد نصيبٌ ناقصاً ممّا وصل ناقصاً ولم يُقبل: لا يُعرف نقصه قبل أن يُقبل",
      {
        batch: less,
        can: { propose_return: true },
        lines: [line(1, { row: row({ status: "returned", step: "accept", came: 45 }) })],
      },
      { action: "wait_accept" },
    ],
    [
      "عاد كلّه ناقصاً قبل أن يصل: لا يُنتظر وصولٌ لن يأتي",
      {
        batch: recorded,
        can: { propose_return: true },
        lines: [
          line(1, { row: row({ status: "returned", step: "gap", due: null, ask: 99, came: 1 }) }),
        ],
        account: money(99),
      },
      { action: "shortfall", count: 1 },
    ],
    [
      "نقصٌ اقترحه غيره",
      {
        batch: recorded,
        can: { confirm: true },
        returns: [back({ kind: "shortfall", bank_ref: null, amount: 5 })],
      },
      { action: "decide_shortfall", count: 1 },
    ],
    [
      "واكتمل ثم اقتُرح أن نصيب أسرةٍ عاد: قرارٌ لا «اكتمل»",
      {
        batch: { ...recorded, closed_at: "2026-12-09T00:00:00Z" },
        can: { confirm: true },
        returns: [back()],
      },
      { action: "decide_return", count: 1 },
    ],
    [
      "اعتمدها ثم قيل إنها لم تُرسل: يُسأل قبل أيّ شيء",
      {
        batch: { status: "submitted" },
        can: { record: true, authorise: true, return: true },
        changed: 1,
      },
      { action: "recheck" },
    ],
    [
      "يسجّلها مسمّى غير من اعتمد",
      { batch: { status: "authorised" }, can: { record: true, record_reason: true } },
      { action: "record_for" },
    ],
  ] as const)("%s", (_name, over, want) => {
    expect(nextAction(screen(over as unknown as Parameters<typeof screen>[0]))).toMatchObject(want);
  });

  it("ما يُحسم في البطاقة: ما عاد ناقصاً وما لم يصل منه شيء، لا من ينتظر أحداً", () => {
    const rows = (["gap", "empty", "decide", "accept", "left", "done"] as const).map((step, i) =>
      line(i + 1, { row: row({ step }) }),
    );
    expect(shortRows(screen({ lines: rows })).map((l) => l.line_no)).toEqual([1, 2]);
  });

  it("سطر الخطوات: ما تمّ، وواحدةٌ «الآن»، وعدّ التسليم والتأكيد", () => {
    const s = screen({
      batch: { ...recorded, received_on: "2026-12-04" },
      steps: steps(5),
      lines: [
        line(1, { row: row({ ...done, handed_on: "2026-12-05" }) }),
        line(2, { row: row({ step: "check", handed_on: "2026-12-05" }) }),
        line(3, { row: row() }),
      ],
    });
    const v = batchSteps(s);
    expect(v.map((x) => x.state)).toEqual(["done", "done", "done", "done", "done", "now", "todo"]);
    expect(v[5]).toMatchObject({ step: "handed", done: 2, of: 3 });
    expect(v[6]).toMatchObject({ step: "confirmed", done: 1, of: 3 });
    expect(v[2]?.mine).toBe(true);
  });

  it("الملغى لا «الآن» فيه", () => {
    const v = batchSteps(screen({ batch: { status: "cancelled" }, steps: steps(2) }));
    expect(v.some((x) => x.state === "now")).toBe(false);
  });
});

describe("ما ينقص قبل أوّل تحويل، بترتيبه", () => {
  const board = (over: Partial<TransferBoard> = {}): TransferBoard => ({
    country: "LK",
    admin: true,
    orgs: [],
    batches: [],
    coverage: [],
    no_setting: 0,
    ...over,
  });
  const org = {
    org_id: "o1",
    org: "دار الرحمة",
    fee_policy: "wamy_bears" as const,
    start_month: "2026-11",
    can_prepare: true,
    can_import: true,
  };
  const cov = (ready: number, out: number) => ({
    org_id: "o1",
    currency: "USD",
    sent: 0,
    open: 0,
    ready,
    out,
  });

  it("مسؤول الحماية ثم الإعداد ثم الكشف ثم التجهيز", () => {
    expect(setupNeeds(board(), { officer: false, settings: [] })).toBe("officer");
    expect(setupNeeds(board(), { officer: true, settings: [] })).toBe("settings");
    expect(
      setupNeeds(board(), { officer: true, settings: [{ country: "LK", status: "proposed" }] }),
    ).toBe("settings_wait");
    // اقتراحٌ لدولةٍ أخرى لا يخصّ هذه.
    expect(
      setupNeeds(board(), { officer: true, settings: [{ country: "PK", status: "proposed" }] }),
    ).toBe("settings");
    const ok = { officer: true, settings: [] };
    expect(setupNeeds(board({ orgs: [org], coverage: [cov(0, 4)] }), ok)).toBe("statement");
    expect(setupNeeds(board({ orgs: [org], coverage: [cov(4, 0)] }), ok)).toBe("prepare");
  });

  it("فريق الدولة لا يعرف حال مسؤول الحماية، فلا يُقال له إنه ناقص", () => {
    expect(setupNeeds(board({ admin: false }), { officer: null, settings: null })).toBe("settings");
  });
});

describe("المكتوب باليد", () => {
  it("المبلغ: فواصل الآلاف تُقبل، وما سواها يُردّ", () => {
    expect(readMoney(" 1,250.50 ", "USD")).toBe("1250.50");
    expect(readMoney("50", "USD")).toBe("50");
    for (const bad of ["", "0", "0.00", "-5", "1e3", "50.123", "1,25", "50 USD", "٥٠"])
      expect(readMoney(bad, "USD"), bad).toBeNull();
  });

  it("وما قسّمته عملتُه إلى ألف يُكتب كما في الكشف", () => {
    expect(readMoney("154.855", "TND")).toBe("154.855");
    expect(readMoney("1,154.855", "KWD")).toBe("1154.855");
    for (const [bad, cur] of [
      ["154.8551", "TND"],
      ["50.123", "USD"],
      ["50.123", "PKR"],
    ] as const)
      expect(readMoney(bad, cur), bad).toBeNull();
  });

  it("مبلغ البنك برمز عملته لا بعلامةٍ مشتركة", () => {
    expect(bankMoney(1250.5, "USD")).toBe("1,250.50 USD");
    expect(bankMoney("300", "LKR")).toBe("300.00 LKR");
  });

  it("اليوم يوم الرياض لا يوم الجهاز، والأشهر تعبر السنة", () => {
    expect(riyadhToday(new Date("2026-12-31T21:30:00Z"))).toBe("2027-01-01");
    expect(recentMonths("2027-01-01", 3)).toEqual(["2027-01", "2026-12", "2026-11"]);
  });

  it("الإيصال: صورةٌ أو PDF، وعشرة ميغابايت على الأكثر", () => {
    expect(checkSlip("image/jpeg", 1000)).toEqual({ ok: true, ext: "jpg" });
    expect(checkSlip("application/pdf", SLIP_MAX_BYTES)).toEqual({ ok: true, ext: "pdf" });
    expect(checkSlip("image/heic", 1000)).toEqual({ ok: false, code: "slip_type" });
    expect(checkSlip("toString", 1000)).toEqual({ ok: false, code: "slip_type" });
    expect(checkSlip("image/png", SLIP_MAX_BYTES + 1)).toEqual({ ok: false, code: "slip_size" });
    expect(checkSlip("image/png", 0)).toEqual({ ok: false, code: "slip_size" });
  });
});

describe("مكان صورة الإيصال", () => {
  const s = (shot: boolean, preparing: boolean, asked: boolean) =>
    photoState({ shot, preparing, asked });

  it("الصورة الجاهزة تُسقط «تنقصه الصورة»، ولو ضُغط الحفظ وهي تُجهَّز", () => {
    expect(s(true, false, true)).toBe("ready");
    expect(s(false, true, true)).toBe("preparing");
    expect(s(true, true, true)).toBe("preparing");
  });

  it("ولا يُقال ناقصٌ إلا لمن طلب الحفظ بلا صورة", () => {
    expect(s(false, false, false)).toBe("empty");
    expect(s(false, false, true)).toBe("missing");
  });
});

describe("صفّ الطفل عند الجهة", () => {
  const r = (over: Partial<OrgRow> = {}): OrgRow => ({
    id: "d1",
    line_no: 1,
    child: "طفل 1",
    month: "2026-11",
    amount: 50,
    due: 50,
    step: "hand",
    ask: 50,
    status: "transferred",
    handed_on: null,
    handed_amount: null,
    handed_currency: null,
    slip: false,
    problem: null,
    return_pending: false,
    short: false,
    more: null,
    parts: [],
    ...over,
  });

  it("حالُ الصفّ من خطوته في القاعدة، ولا تُستنتج من مبلغين", () => {
    const part = { handed_on: "2026-12-05", handed_amount: 20, more: 25 };
    const stuck = { ...part, rest: "stuck" } as const;
    const all: [Partial<OrgRow>, ReturnType<typeof orgRowState>][] = [
      [{}, "todo"],
      [{ step: "arrive", due: null, ask: null }, "todo"],
      [{ step: "accept", due: null, ask: null }, "todo"],
      [{ ...part, short: true }, "short"],
      // زاد النصيب بعد أن سُلّم: ما سُلّم كاملاً يومها ليس ناقصاً.
      [{ ...part, step: "check" }, "more"],
      [{ ...part, status: "delivered" }, "more"],
      [{ ...stuck, step: "check" }, "rest"],
      [{ ...stuck, step: "accept", more: null }, "rest"],
      [{ ...stuck, step: "absent", status: "delivered" }, "rest"],
      [{ ...stuck, step: "gap", status: "delivered" }, "rest"],
      [{ ...stuck, step: "photo", more: null }, "refused"],
      // عاد باقيه كلّه: لا يبقى على الجهة فيه شيء.
      [{ ...stuck, step: "done", status: "delivered", more: null }, "confirmed"],
      [{ ...part, step: "waits", status: "delivered", rest: "waiting" }, "waiting"],
      [{ step: "empty", due: 0, ask: 0 }, "empty"],
      [{ step: "check", handed_on: "2026-12-05", handed_amount: 50 }, "sent"],
      [{ step: "accept", handed_on: "2026-12-05", handed_amount: 50 }, "sent"],
      [{ step: "absent", problem: "other" }, "problem"],
      [{ step: "left", problem: "child_left" }, "problem"],
      [{ step: "waits", status: "waiting_family", problem: "family_unreachable" }, "waiting"],
      [{ step: "done", status: "delivered", handed_on: "2026-12-05" }, "confirmed"],
      [{ step: "done", status: "returned" }, "returned"],
      [{ step: "decide", return_pending: true }, "return_pending"],
    ];
    for (const [over, want] of all) expect(orgRowState(r(over)), JSON.stringify(over)).toBe(want);
  });

  it("كم تُسلّم: مبلغُ الخطوة، أو باقي من سُلّم له، أو ما في الإيصال الذي رُدّ", () => {
    expect(toHand(r({ ask: 1.125 }))).toBe(1.125);
    expect(toHand(r({ step: "check", ask: 20, handed_on: "2026-12-05", more: 25 }))).toBe(25);
    expect(toHand(r({ step: "photo", ask: 15, handed_on: "2026-12-05", more: null }))).toBe(15);
    expect(toHand(r({ step: "accept", ask: null }))).toBeNull();
  });

  it("كم بقي، ومن التالي", () => {
    const rows = [
      r({ id: "a", status: "delivered", step: "done" }),
      r({ id: "b", handed_on: "2026-12-05", handed_amount: 20, short: true }),
      r({ id: "c" }),
    ];
    expect(orgProgress({ rows })).toEqual({ done: 1, of: 3, left: 2, nextId: "b" });
    // حُفظ «ب» ناقصاً: التالي «ج» لا «ب» نفسه؛ وبعد «ج» يعود إلى «ب».
    expect(nextOrgRow({ rows }, "b")).toBe("c");
    expect(nextOrgRow({ rows }, "c")).toBe("b");
    expect(nextOrgRow({ rows: [r({ id: "a" })] }, "a")).toBeNull();
  });

  it("وما وصل ينتظر من يقبله: لا يُطلب تسليمٌ جديد، ويبقى العدد صادقاً", () => {
    const waits = { step: "accept", due: null, ask: null } as const;
    const rows = [
      r({ id: "a", ...waits, handed_on: "2026-12-05", handed_amount: 50 }),
      r({ id: "b", ...waits }),
      r({ id: "c", due: null, step: "photo", slip_refused: "التوقيع ناقص" }),
    ];
    expect(orgProgress({ rows })).toEqual({ done: 1, of: 3, left: 1, nextId: "c" });
    expect(nextOrgRow({ rows }, "a")).toBe("c");
  });

  it("ما في الإيصال الأخير وحده: المجموع ناقصاً ما سُلّم قبله", () => {
    const part = { handed_on: "2026-12-05", amount: 33.33, confirmed: true };
    expect(lastHanded(50, [part])).toBe(16.67);
    expect(lastHanded(50, undefined)).toBe(50);
    expect(lastHanded(null, [])).toBe(0);
    // ألفُ الدينار لا يُقرَّب.
    expect(lastHanded(12.375, [{ amount: 1.125 }])).toBe(11.25);
  });
  it("ما حُفظ لأسرةٍ لم يُوصل إليها يبقى ظاهراً بعد أن يكتمل التحويل", () => {
    const kept = r({ id: "b", step: "absent", problem: "family_unreachable" });
    const wait = r({ id: "c", step: "waits", status: "waiting_family" });
    const done = r({ id: "a", step: "done", status: "delivered", handed_on: "2027-01-04" });
    expect(orgKept({ rows: [done, kept, wait] })).toEqual([wait]);
  });

  it("ما نقص في الطريق يُقال بعملة التحويل وحدها", () => {
    const at = (received_amount: number | null, received_currency: string | null, expected = 250) =>
      orgMissing({ received_amount, received_currency, currency: "USD", expected });
    expect(at(245.1, "USD")).toBe(4.9);
    expect(at(250, "USD")).toBe(0);
    // أعاد البنك خمسين قبل أن يصل: لا ينقص شيء ممّا كان منتظراً.
    expect(at(200, "USD", 200)).toBe(0);
    expect(at(248.875, "USD")).toBe(1.125);
    expect(at(60000, "LKR")).toBe(0);
    expect(at(null, null)).toBe(0);
  });
});

describe("رابط «المحجوز» في دولة", () => {
  it("ما تكتبه شاشةٌ تقرؤه الأخرى، وما سواه لا يفتح شيئاً", () => {
    expect(heldCountry(`#${heldHash("SN")}`)).toBe("SN");
    for (const x of ["", "#held-", "#held-SENEGAL", "#transfers-title", "#held-<b>"])
      expect(heldCountry(x)).toBe("");
  });
});

describe("ما عاد ليس تسليماً", () => {
  const counted = (rows: Partial<LineRow>[]) =>
    batchSteps(
      screen({
        batch: { status: "recorded", received_on: "2026-12-04" },
        lines: rows.map((r, i) => line(i + 1, { row: row({ id: `d${i}`, ...r }) })),
      }),
    ).filter((s) => s.step === "handed" || s.step === "confirmed");

  it("تحويلٌ عاد مال صفّه الوحيد: سُلّم 0 من 1 وعاد 1، والخطوتان تمّتا", () => {
    for (const s of counted([{ status: "returned", step: "done", returned_on: "2026-12-06" }]))
      expect(s).toMatchObject({ state: "done", done: 0, of: 1, back: 1 });
  });

  it("المؤكَّد والمحفوظ لأسرةٍ والعائد، كلٌّ في عدده", () => {
    const [handed, confirmed] = counted([
      { status: "delivered", step: "done", handed_on: "2026-12-05" },
      { status: "waiting_family", step: "waits", problem: "family_unreachable" },
      { status: "returned", step: "done" },
      { step: "check", handed_on: "2026-12-05", short: false },
    ]);
    expect(handed).toMatchObject({ state: "done", done: 2, of: 4, back: 1, kept: 1 });
    expect(confirmed).toMatchObject({ done: 1, of: 4, back: 1, kept: 1 });
    expect(confirmed?.state).not.toBe("done");
  });

  it("من أخذ بعض نصيبه وعاد باقيه كلّه: لا خطوة تبقى «لم تتمّ» في تحويلٍ اكتمل", () => {
    const part = { status: "delivered", handed_on: "2026-12-05", rest: "stuck" } as const;
    for (const s of counted([{ ...part, step: "done" }])) expect(s.state).toBe("done");
    expect(counted([{ ...part, step: "absent" }])[1]?.state).not.toBe("done");
  });
});

describe("إيصالٌ أُعيد إلى الجهة", () => {
  const r = (over: Partial<OrgRow>): OrgRow => ({
    id: "r1",
    line_no: 1,
    child: "أمينة",
    month: "2026-11",
    amount: 50,
    due: 50,
    step: "hand",
    ask: 50,
    status: "transferred",
    handed_on: null,
    handed_amount: null,
    handed_currency: null,
    slip: false,
    problem: null,
    return_pending: false,
    short: false,
    more: null,
    parts: [],
    ...over,
  });
  it("ينتظر الجهة كغير المسجَّل، ويُقال إنه أُعيد", () => {
    const back = r({ step: "photo", slip_refused: "التوقيع ناقص" });
    expect(orgRowState(back)).toBe("refused");
    expect(orgProgress({ rows: [back] })).toMatchObject({
      done: 0,
      left: 1,
      nextId: "r1",
    });
    // إيصالُ تسليمٍ ثانٍ رُدّ والأوّل مؤكَّد: ينتظر الجهة أيضاً. والتسجيل الجديد تمحو به القاعدة السبب.
    const first = { status: "delivered", handed_on: "2026-12-06", handed_amount: 30 } as const;
    expect(orgRowState(r({ ...first, step: "photo", slip_refused: "ناقص" }))).toBe("refused");
  });
});

describe("سجلّ التحويل", () => {
  it("كلّ خطوةٍ تكتبها القاعدة على تحويلٍ أو سطرٍ أو مالٍ عائد لها كلمتها", () => {
    const dir = "supabase/migrations";
    const sql = readdirSync(dir)
      .filter((f) => /^20261230[2-4]/.test(f))
      .map((f) => readFileSync(`${dir}/${f}`, "utf8"))
      .join("\n");
    const found = [...sql.matchAll(/transfer_log\(\s*'([a-z_]+)',\s*'(batch|line|return)'/g)].map(
      (x) => x[1] ?? "",
    );
    expect(found.length).toBeGreaterThan(15);
    const known: readonly string[] = LOG_ACTIONS;
    // بلاغ انتقال طفلٍ لا يخرج من طابور الحماية إلى السجلّ.
    expect(
      [...new Set(found)].filter((a) => a !== "child_left_ticket" && !known.includes(a)),
    ).toEqual([]);
  });
});
