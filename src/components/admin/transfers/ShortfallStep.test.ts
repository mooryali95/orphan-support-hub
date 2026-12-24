import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ShortfallStep } from "@/components/admin/transfers/ShortfallStep";
import type { BatchLine, BatchScreen } from "@/lib/transfers";

vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: (fn: unknown) => fn,
}));

/** أُرسل 185 ووصل 170، وعاد من نصيب طفلٍ ثمانون. */
const shown = (state: "short" | "accepted", due: number, missing: number) => {
  const line = {
    id: "l1",
    line_no: 1,
    child: "بلال",
    sent: 100,
    row: { id: "d1", status: "returned", due, missing, return_pending: false },
  } as unknown as BatchLine;
  const screen = {
    batch: { id: "b1", currency: "USD", received_currency: "USD", received_state: state },
    lines: [line],
    account: { undistributed: missing, waiting: 0, remainder: 0, leftover: missing, before_gap: 0 },
    can: { propose_return: true },
  } as unknown as BatchScreen;
  return renderToStaticMarkup(
    createElement(ShortfallStep, { line, screen, onDone: async () => {} }),
  )
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u2066-\u2069\u200e\u200f]/g, "");
};

describe("نصيبٌ عاد ناقصاً", () => {
  it("قبل قبول ما وصل لا يُقال كم ينقصه، ولا يُعرض تسجيل النقص", () => {
    const text = shown("short", 100, 20);
    expect(text).toContain("80.00");
    expect(text).not.toMatch(/20\.00|100\.00|لن يعود/);
  });

  it("وبعده يُقال من نصيبه ممّا وصل", () => {
    const text = shown("accepted", 91.89, 11.89);
    expect(text).toMatch(/80\.00.*91\.89.*11\.89/s);
    expect(text).toContain("الباقي لن يعود");
  });
});
