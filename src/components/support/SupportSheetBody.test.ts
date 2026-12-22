import { createElement, type ComponentProps } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import { SupportSheetBody } from "@/components/support/SupportSheetBody";

/*
 * الفعل ظاهرٌ دائماً في بطاقة الخريطة، فيُضغط من أوّل النموذج: سبب الرفض يُرى لحظة ظهوره. تعتمد
 * البطاقة (styles.css) على أنّه ابنٌ مباشرٌ لجسم الورقة في أيّ فتحةٍ جاء، ويُمرَّر إليه عند ظهوره.
 */
vi.mock("@tanstack/react-router", () => ({ Link: "a" }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const target = { key: "country:PK", label: "هذه الدولة", scope: "country" };
const base: ComponentProps<typeof SupportSheetBody> = {
  targets: [target],
  target,
  onTarget: () => {},
  track: "qualification",
  onTrack: () => {},
  monthly: null,
  monthlyWhom: "باكستان",
  payList: [{ currency: "USD", kind: "base" }] as never,
  currency: "USD",
  onCurrency: () => {},
  amounts: [],
  amount: 50,
  onAmount: () => {},
  cta: createElement("button", null, "سجّل"),
};
const refusal = createElement("p", { role: "alert" }, "تعذّر التسجيل.");

describe("سبب الرفض في ورقة الدعم", () => {
  it.each(["after", "confirm"] as const)("ابنٌ مباشرٌ لجسم الورقة من فتحة %s", async (slot) => {
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(createElement(SupportSheetBody, { ...base, [slot]: refusal }));
    });
    const alert = view.root.find((n) => n.type === "p" && n.props["role"] === "alert");
    let up = alert.parent;
    while (up && typeof up.type !== "string") up = up.parent;
    expect(up?.props).toHaveProperty("data-sheet-body");
    expect(view.root.findAll((n) => n.props["data-sheet-cta"] !== undefined)).toHaveLength(1);
  });

  it("يُمرَّر إليه مرّةً عند ظهوره، لا مع كلّ رسم", async () => {
    const seen = { scrollIntoView: vi.fn() };
    let shown: typeof seen | null = null;
    const createNodeMock = () => ({ querySelector: () => shown, closest: () => null });
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(createElement(SupportSheetBody, base), { createNodeMock });
    });
    expect(seen.scrollIntoView).not.toHaveBeenCalled();
    shown = seen;
    await act(async () =>
      view.update(createElement(SupportSheetBody, { ...base, after: refusal })),
    );
    await act(async () =>
      view.update(createElement(SupportSheetBody, { ...base, after: refusal, amount: 60 })),
    );
    expect(seen.scrollIntoView).toHaveBeenCalledTimes(1);
  });
});
