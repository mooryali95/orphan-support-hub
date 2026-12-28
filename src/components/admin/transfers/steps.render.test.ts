import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement as h } from "react";
import { act, create, type ReactTestInstance } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BatchDetail } from "@/components/admin/transfers/BatchDetail";
import { LocaleProvider, type Locale } from "@/lib/locale";
import type { BatchScreen, LineRow } from "@/lib/transfers";

const sent = vi.fn();
vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/transfers.functions", async (real) => ({
  ...(await real<object>()),
  proposeTransferShortfall: (x: { data: object }) => sent("shortfall", x.data),
  proposeTransferReturn: (x: { data: object }) => sent("return", x.data),
  acceptFamilyWait: (x: { data: object }) => sent("wait", x.data),
}));

/** أجوبةٌ بشكل `transfer_batch_screen`، وفيها ما تقرؤه النسخة المنشورة أيضاً: كلُّ حالٍ ببطاقتها وأزرارها ومبلغها. */
const row = (n: number, over: Partial<LineRow> & { missing?: number }) => ({
  id: `r${n}`,
  status: "delivered",
  handed_on: null,
  handed_amount: null,
  handed_currency: null,
  due: 45,
  step: "done",
  ask: null,
  ask_currency: "USD",
  short: false,
  more: null,
  rest: null,
  problem: null,
  waiting_reason: null,
  slip: false,
  slip_refused: null,
  returned_on: null,
  missing: null,
  came: null,
  return_pending: false,
  ...over,
});
const given = { handed_on: "2026-12-05", handed_amount: 20, handed_currency: "USD", slip: true };
const part = { ...given, rest: "stuck", problem: "family_unreachable" } as const;
type Who = "confirm" | "propose_return";
const drawn = async (
  who: Who,
  rows: ReturnType<typeof row>[],
  over: { batch?: object; account?: object } = {},
  locale: Locale = "ar",
) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  const client = new QueryClient();
  const data = {
    batch: {
      id: "b1",
      batch_no: "TB-000009",
      country: "LK",
      org_id: "o1",
      org: "دار الرحمة",
      currency: "USD",
      month: "2026-11",
      status: "recorded",
      total: 150,
      fee_total: 0,
      fee_policy: "wamy_bears",
      hash: "h",
      transferred_on: "2026-12-02",
      received_on: "2026-12-04",
      received_amount: 135,
      received_currency: "USD",
      received_state: "accepted",
      received_rate: null,
      platform_rate: null,
      platform_rate_on: null,
      closed_at: null,
      ...over.batch,
    },
    lines: rows.map((r, i) => ({
      id: `l${i + 1}`,
      line_no: i + 1,
      child: `طفل ${i + 1}`,
      month: "2026-11",
      paid: 50,
      refunded: 0,
      fee: 0,
      sent: 50,
      resent: false,
      moved: null,
      moved_said: false,
      row: r,
    })),
    excluded: [],
    account: {
      undistributed: 0,
      waiting: 0,
      open_rows: 0,
      before_gap: 0,
      remainder: 0,
      leftover: 0,
      back: null,
      ...over.account,
    },
    returns: [],
    ready_left_out: 0,
    changed: 0,
    corrections: [],
    can: { [who]: true },
    steps: [],
    why: { confirm: who === "confirm" ? null : "not_named" },
    expected: 150,
    not_sent: null,
    accepted: null,
    named: null,
    refs: {},
  } as unknown as BatchScreen;
  client.setQueryData(["transfer-batch", "b1"], { ok: true, data });
  await import("@/components/admin/transfers/RestSteps");
  let page!: ReturnType<typeof create>;
  await act(async () => {
    page = create(
      h(
        QueryClientProvider,
        { client },
        h(LocaleProvider, {
          locale,
          children: h(BatchDetail, { id: "b1", onBack: () => {}, onOpen: () => {} }),
        }),
      ),
    );
  });
  const words = (n: ReactTestInstance | string): string =>
    typeof n === "string" ? n : n.children.map(words).join(" ");
  const said = (n: ReactTestInstance) => words(n).replace(/[\u2066-\u2069]/g, "");
  const all = (key: string, from: ReactTestInstance = page.root) =>
    from.findAll((n) => typeof n.type === "string" && n.props[key] !== undefined);
  const card = all("data-transfer-next")[0]!;
  return {
    act: card.props["data-transfer-next"],
    card: said(card),
    line: (n: number) => said(all("data-transfer-line")[n - 1]!),
    mine: () => said(all("data-lines")[0]!),
    buttons: (from?: ReactTestInstance) =>
      all("data-reason-step", from).map((n) => n.props["data-reason-step"]),
    inCard: () => all("data-reason-step", card).map((n) => n.props["data-reason-step"]),
    /** يُفتح الزرّ رقم `i` بهذا الاسم، وتُقرأ جملتُه، ثم يُرسل. */
    press: async (hook: string, i = 0) => {
      const button = all("data-reason-step").filter((n) => n.props["data-reason-step"] === hook)[i];
      await act(async () => button?.props["onClick"]());
      const form = all("data-reason-form")[0]!;
      const text = said(form);
      await act(async () => form.props["onSubmit"]({ preventDefault() {} }));
      return text;
    },
  };
};

describe("حالُ الصفّ من الخادم: بطاقتُه وزرُّه ومبلغُه", () => {
  beforeEach(() => sent.mockReset().mockResolvedValue({ ok: false, error: "bad_state", more: {} }));
  const absent = row(1, { ...part, step: "absent", ask: 25, more: 25 });

  it("أُكّد ما أخذته الأسرة وبقي باقيها: سؤالٌ أيُنتظر لها، لا «افتح كلّ إيصال»", async () => {
    for (const [locale, not, title] of [
      ["ar", "افتح كلّ إيصال", "أيُنتظر لها"],
      ["en", "Open each slip", "should the money wait for it"],
    ] as const) {
      const s = await drawn("confirm", [absent], {}, locale);
      expect(s.act).toBe("absent");
      expect(s.card).toContain(title);
      expect(s.card).not.toContain(not);
      expect(s.mine()).toMatch(/^(تنتظر قرارك|Waiting for your decision) \(/);
      expect(s.buttons()).toEqual(["rest-wait"]);
    }
    expect((await drawn("propose_return", [absent])).act).toBe("wait_absent");
  });

  it("عاد معظم الباقي ونقص رسمُ البنك: ما بقي للمعتمِد بمبلغه، ولا يُعرض على المؤكِّد أن يُنتظر", async () => {
    const gap = row(1, { ...part, step: "gap", ask: 1, more: 1 });
    const s = await drawn("propose_return", [gap]);
    expect(s.act).toBe("shortfall");
    expect(s.card).toMatch(/عاد بعض الباقي من نصيبها، وبقي\s+\S*1\.00/);
    // في بطاقتها وحدها، لا في سطرها أيضاً.
    expect(s.inCard()).toEqual(["return", "rest-lost"]);
    expect(s.buttons()).toEqual(["return", "rest-lost"]);
    await s.press("rest-lost");
    expect(sent).toHaveBeenCalledWith("shortfall", { row: "r1", reason: "", seen: 1 });
    expect((await drawn("confirm", [gap])).buttons()).toEqual([]);
  });

  it("رُدّت صورةُ من أخذ بعض نصيبه: الصفّ عند الجهة، ولا زرّ للمؤكِّد فيه", async () => {
    const photo = row(1, {
      status: "transferred",
      rest: "stuck",
      problem: "family_unreachable",
      step: "photo",
      ask: 20,
      slip_refused: "لا يُقرأ التوقيع",
    });
    const s = await drawn("confirm", [photo]);
    expect(s.act).toBe("wait_handover");
    expect(s.buttons()).toEqual([]);
    expect(s.line(1)).toContain("تنتظر تسجيل الجهة");
    expect(s.line(1)).toContain("لا يُقرأ التوقيع");
    expect(s.line(1)).not.toContain("أكّد ما سُلّم أوّلاً");
  });

  it("باقي التحويل بألف الدينار: ما فوق الزرّ هو ما يُرسَل", async () => {
    for (const locale of ["ar", "en"] as const) {
      sent.mockClear();
      const s = await drawn(
        "propose_return",
        [row(1, { ...given, handed_currency: "KWD" })],
        {
          batch: { currency: "KWD", received_currency: "KWD", received_amount: 100 },
          account: { before_gap: 1.125, leftover: 0, back: { amount: 1.125, currency: "KWD" } },
        },
        locale,
      );
      expect(s.act).toBe("remainder");
      expect(s.card).toContain("1.125");
      expect(await s.press("return")).toContain("1.125");
      expect(sent.mock.calls[0]?.[1]).toMatchObject({ batch: "b1", seen: 1.125 });
    }
  });

  it("طفلان نقصا من بابين: لكلٍّ نقصُه بمبلغه، ولا يُقال لأحدهما مبلغُ أخيه", async () => {
    const early = { status: "returned", due: null, came: 40, step: "gap", ask: 10, missing: 10 };
    const late = { status: "returned", due: 50, came: 49, step: "gap", ask: 1, missing: 1 };
    const s = await drawn("propose_return", [row(1, early as never), row(2, late as never)], {
      batch: { received_state: "ok" },
      account: { leftover: 1, before_gap: 10, back: { amount: 1, currency: "USD" } },
    });
    expect(s.card).toMatch(/40\.00[^.]*من[^.]*50\.00[^.]*وينقصه[^.]*10\.00/);
    // ما عاد ناقصاً يرفض الخادم تسجيل باقيه على سطره: زرُّه في البطاقة وحدها.
    expect(s.buttons().filter((b) => b === "return")).toEqual(
      s.inCard().filter((b) => b === "return"),
    );
    expect(await s.press("shortfall", 0)).toMatch(/نقصٌ قدره \S*10\.00/);
    expect(sent).toHaveBeenLastCalledWith("shortfall", { row: "r1", reason: "", seen: 10 });
    const again = await drawn("propose_return", [row(1, early as never), row(2, late as never)], {
      batch: { received_state: "ok" },
      account: { leftover: 1, before_gap: 10, back: { amount: 1, currency: "USD" } },
    });
    expect(await again.press("shortfall", 1)).toMatch(/نقصٌ قدره \S*1\.00/);
    expect(sent).toHaveBeenLastCalledWith("shortfall", { row: "r2", reason: "", seen: 1 });
  });

  it("قبل أن يُسجَّل عائدُ من أخذ بعض نصيبه يُقال إنه لا يُرسل إليه من نفسه", async () => {
    for (const [locale, text] of [
      ["ar", "لا يُرسل إليها من نفسه"],
      ["en", "is not sent to the family again by itself"],
    ] as const)
      expect(await (await drawn("propose_return", [absent], {}, locale)).press("return")).toContain(
        text,
      );
  });

  it("نصيبٌ لم يُقبل ما وصل منه: يُملأ حقلُ عودته بما يقبله الخادم اليوم", async () => {
    const s = await drawn(
      "propose_return",
      [row(1, { status: "transferred", step: "accept", ask: 39.99, due: 45 })],
      { batch: { received_state: "short" } },
    );
    await s.press("return");
    expect(sent.mock.calls[0]?.[1]).toMatchObject({ row: "r1", amount: "39.99" });
  });
});
