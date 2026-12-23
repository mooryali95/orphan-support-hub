import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

// loaded before the clock of any test starts: the slot's own import then only reads what is here,
// so a busy machine never decides the result
import "@/components/support/DedicationChoice";
import { DedicationSlot } from "@/components/support/DedicationSlot";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

describe("the place of «عمّن هذا العطاء؟»", () => {
  it("the server keeps its room and draws no control that hydration could take back", () => {
    const html = renderToString(createElement(DedicationSlot, { value: null, onChange: vi.fn() }));
    expect(html).toContain("min-h-[46px]");
    expect(html).not.toMatch(/<(details|summary|input|fieldset)/);
    // no Suspense boundary to abandon either (React marks one with <!--$-->)
    expect(html).not.toContain("<!--$");
  });

  it("the browser then shows the four answers, and the choice reaches the page", async () => {
    const onChange = vi.fn();
    let renderer: ReactTestRenderer | undefined;
    await act(async () => {
      renderer = create(createElement(DedicationSlot, { value: null, onChange }));
    });
    const root = renderer!.root;
    await vi.waitFor(() => expect(root.findAllByType("input")).toHaveLength(4));
    const mother = root.findByProps({ value: "mother", type: "radio" });
    await act(async () => mother.props["onChange"]());
    expect(onChange).toHaveBeenCalledWith("mother");
  });
});
