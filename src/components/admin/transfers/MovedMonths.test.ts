import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { BatchScreen } from "@/lib/transfers";
import type { MovedChild } from "@/lib/transfers.functions";

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: Record<string, unknown> = {};
    chain["middleware"] = () => chain;
    chain["validator"] = () => chain;
    chain["handler"] = () => async () => null;
    return chain;
  },
  createIsomorphicFn: () => ({
    client: () => ({ server: () => () => "ar" }),
    server: () => ({ client: () => () => "ar" }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { MovedMonths } = await import("./MovedMonths");
const { BatchLines } = await import("./BatchLines");
const { TRANSFERS_COPY } = await import("./copy");
const { movedCount } = await import("@/lib/transfers");
const c = TRANSFERS_COPY.ar;

const child: MovedChild = {
  child_id: "00000000-0000-4000-8000-000000000001",
  child: "طفل المثال",
  from: "الدار الأولى",
  org: "الدار الثانية",
  decision: null,
  months: [
    {
      id: "00000000-0000-4000-8000-0000000000a1",
      month: "2026-08",
      amount: 50,
      currency: "USD",
    },
    {
      id: "00000000-0000-4000-8000-0000000000a2",
      month: "2026-09",
      amount: 54,
      currency: "USD",
    },
  ],
};
const show = (over: Partial<MovedChild> = {}) =>
  renderToStaticMarkup(createElement(MovedMonths, { m: { ...child, ...over }, onDone: () => {} }));

describe("أشهرٌ دُفعت قبل أن ينتقل الطفل", () => {
  it("يُسأل عن كلّ شهرٍ بمبلغه وجهتيه، والجوابان كلاهما أمام المدير", () => {
    const html = show();
    expect(html).toContain("من الدار الأولى إلى الدار الثانية");
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).toContain("54");
    expect(html).toContain('data-reason-step="moved-outside"');
    expect(html).toContain('data-reason-step="moved-send"');
    expect(html).not.toContain(c.movedSaid.send);
  });
  it("وما قيل يُقال كما قيل، ولا يُعرض إلا تصحيحه", () => {
    const outside = show({ decision: "outside" });
    expect(outside).toContain(c.movedSaid.outside);
    expect(outside).not.toContain('data-reason-step="moved-outside"');
    expect(outside).toContain('data-reason-step="moved-send"');
    expect(show({ decision: "send" })).toContain('data-reason-step="moved-outside"');
  });
  it("وعددُها في رأس اللوحة من التغطية نفسها", () => {
    const x = { org_id: "o", currency: "USD", sent: 0, open: 0, ready: 0, out: 3 };
    expect(
      movedCount({
        coverage: [
          { ...x, out_by_code: { moved_unsettled: 2, held: 1 } as never },
          { ...x, currency: "EUR", out_by_code: { moved_unsettled: 1 } },
          x,
        ],
      }),
    ).toBe(3);
  });
});

/** ما يقرؤه من يعتمد في سطر شهرٍ دُفع والطفل عند جهةٍ أخرى: ما ثبت وحده. */
describe("سطرُ شهرٍ دُفع قبل الانتقال، قبل أن يُعتمد", () => {
  const line = (over: object) =>
    renderToStaticMarkup(
      createElement(BatchLines, {
        screen: {
          batch: { id: "b1", status: "submitted", currency: "USD", fee_policy: "wamy_bears" },
          lines: [
            { id: "l1", line_no: 1, child: "طفل المثال", month: "2026-12", paid: 50, refunded: 0 },
          ].map((x) => ({ ...x, fee: 0, sent: 50, resent: false, row: null, ...over })),
          refs: {},
          can: {},
          why: {},
        } as unknown as BatchScreen,
        onDone: async () => {},
      }),
    );
  it("ما أرسله إعدادُ جهته الأولى لا يُقال إنّ أحداً راجعه", () => {
    const html = line({ moved: "الدار الأولى", moved_said: false });
    expect(html).toContain("دُفعت والطفل عند الدار الأولى، قبل أن ينتقل إلى هذه الجهة.");
    expect(html).not.toMatch(/قيل|مديرٌ|قبل بداية/);
  });
  it("وما قال فيه مديرٌ يُقال إنه قاله", () => {
    expect(line({ moved: "الدار الأولى", moved_said: true })).toContain(
      "وقال مديرٌ إنها لم تُسوَّ هناك.",
    );
  });
  it("ومن لم ينتقل لا سطر له", () => {
    expect(line({ moved: null, moved_said: false })).not.toContain("data-line-moved");
  });
});
