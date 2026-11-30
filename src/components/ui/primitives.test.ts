import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { formatMoney, formatMoneyExact } from "@/lib/format";

import { dirIconFor } from "./dir-icon";
import { Money, moneyText } from "./money";
import { PanelState } from "./panel-state";
import { StateChip } from "./state-chip";

describe("Money", () => {
  it("يطابق formatMoney وformatMoneyExact بأرقامٍ لاتينية معزولة", () => {
    expect(moneyText(1234.5, "USD", "ar")).toBe(formatMoney(1234.5, "USD", "ar"));
    expect(moneyText(12.5, "EUR", "en", { exact: true })).toBe(formatMoneyExact(12.5, "EUR", "en"));
    expect(moneyText(50, "USD", "ar")).toMatch(/^⁨.*50.*⁩$/);
    expect(moneyText(50, "USD", "ar")).not.toContain("US$");
  });

  it("الأرقام الهندية اختيارٌ صريح لا افتراض", () => {
    expect(moneyText(50, "USD", "ar", { digits: "arab" })).toContain("٥٠");
    expect(moneyText(50, "USD", "ar")).not.toContain("٥");
  });

  it("المكوّن يكتب العملة ويصفّ الأرقام", () => {
    const html = renderToStaticMarkup(
      createElement(Money, { amount: 10, currency: "EUR", locale: "en" }),
    );
    expect(html).toContain('data-money="EUR"');
    expect(html).toContain("tabular-nums");
    expect(html).toContain("€");
  });
});

describe("DirIcon", () => {
  it("الأمام يسارٌ في العربية ويمينٌ في الإنجليزية", () => {
    expect(dirIconFor("forward", "rtl", "chevron")).toBe(ChevronLeft);
    expect(dirIconFor("forward", "ltr", "chevron")).toBe(ChevronRight);
    expect(dirIconFor("back", "rtl", "arrow")).toBe(ArrowRight);
    expect(dirIconFor("back", "ltr", "arrow")).toBe(ArrowLeft);
  });
});

describe("StateChip", () => {
  it("شارة النموذجي تقول «محاكاة» ولا تحمل ختماً", () => {
    const html = renderToStaticMarkup(createElement(StateChip, { tone: "sample" }));
    expect(html).toContain("محاكاة");
    expect(html).toContain('data-chip="sample"');
    expect(html).toContain("border-dashed");
    expect(html).not.toMatch(/seal/i);
  });
});

describe("PanelState", () => {
  const render = (props: Parameters<typeof PanelState>[0]) =>
    renderToStaticMarkup(createElement(PanelState, props));

  it("أربع حالات مصمَّمة بعلاماتها", () => {
    expect(render({ pending: true, children: "x" })).toContain('data-panel-state="loading"');
    expect(render({ pending: false, denied: true, children: "x" })).toContain(
      'data-panel-state="denied"',
    );
    expect(render({ pending: false, failed: true, children: "x" })).toContain(
      'data-panel-state="error"',
    );
    expect(render({ pending: false, empty: true, emptyTitle: "لا شيء", children: "x" })).toContain(
      'data-panel-state="empty"',
    );
    expect(render({ pending: false, children: "x" })).toBe("x");
  });

  it("المنع يسبق التعذّر ولا يكشف المحتوى", () => {
    const html = render({ pending: false, denied: true, failed: true, children: "secret" });
    expect(html).toContain('data-panel-state="denied"');
    expect(html).not.toContain("secret");
  });
});
