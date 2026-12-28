import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import RestSteps from "@/components/admin/transfers/RestSteps";
import type { BatchLine, BatchScreen, LineRow } from "@/lib/transfers";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));

/** أسرةٌ أخذت عشرين من خمسةٍ وأربعين ثم غابت: ما أخذته لا يُمسّ، ولباقيها طريقٌ وزرٌّ عند من يقرّره. */
const drawn = (row: Partial<LineRow>, who: "confirm" | "propose_return") => {
  const out = renderToString(
    createElement(RestSteps, {
      line: {
        id: "l1",
        line_no: 1,
        child: "خديجة",
        sent: 50,
        row: {
          id: "r1",
          status: "delivered",
          handed_on: "2026-12-05",
          handed_amount: 20,
          handed_currency: "USD",
          due: 45,
          step: "absent",
          ask: 25,
          ask_currency: "USD",
          short: false,
          more: 25,
          rest: "stuck",
          problem: "family_unreachable",
          return_pending: false,
          ...row,
        },
      } as BatchLine,
      screen: {
        batch: { received_currency: "USD", currency: "USD" },
        can: { [who]: true },
        why: {},
      } as unknown as BatchScreen,
      onDone: async () => {},
    }),
  );
  return {
    text: out.replace(/<[^>]*>/g, " ").replace(/[\u2066-\u2069]/g, ""),
    steps: [...out.matchAll(/data-reason-step="([^"]+)"/g)].map((m) => m[1]),
  };
};

describe("باقي أسرةٍ أخذت بعض نصيبها", () => {
  it("بعد أن أُكّد ما أخذته: المؤكِّد يقبل الانتظار، والمعتمِد يسجّل العائد أو النقص", () => {
    const { text, steps } = drawn({}, "confirm");
    expect(text).toMatch(/لم تأخذ الأسرة الباقي من نصيبها، وهو .?25\.00/);
    expect(text).toContain("لم تصل الجهة إلى الأسرة");
    expect(steps).toEqual(["rest-wait"]);
    expect(drawn({}, "propose_return").steps).toEqual(["return", "rest-lost"]);
  });

  it("قبل أن يُؤكَّد ما أخذته، أو والعائد ينتظر القرار: لا زرّ يُردّ على ضاغطه", () => {
    const { text, steps } = drawn(
      { status: "transferred", step: "check", ask: 20 },
      "propose_return",
    );
    expect(text).toMatch(/وهو .?25\.00/);
    expect(text).toContain("أكّد ما سُلّم أوّلاً");
    expect(steps).toEqual([]);
    const decide = { step: "decide", return_pending: true, more: null } as const;
    expect(drawn(decide, "propose_return").steps).toEqual([]);
    expect(drawn(decide, "confirm").steps).toEqual([]);
  });

  it("ومن تُنتظر بباقيها قد يعود أو يُسجَّل نقصه، ولا تُنتظر مرّتين. ومن غادر لا يُنتظر", () => {
    const waits = { rest: "waiting", step: "waits" } as const;
    expect(drawn(waits, "propose_return").steps).toEqual(["return", "rest-lost"]);
    expect(drawn(waits, "confirm").steps).toEqual([]);
    expect(drawn({ step: "left", problem: "child_left" }, "confirm").steps).toEqual([]);
  });
});
