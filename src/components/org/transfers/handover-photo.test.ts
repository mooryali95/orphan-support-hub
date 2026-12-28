import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeAll, describe, expect, it, vi } from "vitest";

const resize = vi.hoisted(() => ({ done: (_: Blob) => {} }));
vi.mock("@/lib/shrink-photo", () => ({
  shrinkPhoto: () => new Promise<Blob>((done) => (resize.done = done)),
}));
vi.mock("@tanstack/react-router", async (real) => ({ ...(await real<object>()), Link: "a" }));

import { HandoverForm } from "@/components/org/transfers/HandoverForm";
import type { OrgRow } from "@/lib/transfers";

/** هاتفٌ بطيء: بين اختيار الصورة وجاهزيتها ثوانٍ، ومن ضغط «سجّل» فيها لا يُترك بلا جواب. */
describe("a slip photo that is still being prepared", () => {
  beforeAll(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    URL.createObjectURL = () => "blob:slip";
    URL.revokeObjectURL = () => {};
  });

  it("the save button waits and says so, for the first photo and for one that replaces it", async () => {
    const row = {
      id: "r1",
      line_no: 1,
      child: "أمينة",
      amount: 50,
      due: 50,
      step: "hand",
      ask: 50,
      handed_on: null,
    } as OrgRow;
    let page!: ReactTestRenderer;
    await act(async () => {
      page = create(
        createElement(HandoverForm, {
          row,
          currency: "USD",
          sentOn: "2026-12-20",
          day: "2026-12-23",
          onSaved: async () => {},
        }),
        { createNodeMock: () => ({ focus() {}, click() {} }) },
      );
    });
    const save = () => page.root.findByProps({ "data-save-handover": true, type: "submit" });
    const camera = () => page.root.findByProps({ "data-camera": true });
    const file = new Blob(["slip"], { type: "image/jpeg" });
    for (const turn of ["first", "again"]) {
      await act(async () =>
        camera().props["onChange"]({ target: { files: [file], value: "slip.jpg" } }),
      );
      expect(save().props["disabled"], turn).toBe(true);
      expect(save().props["children"], turn).toBe("تُجهَّز الصورة…");
      await act(async () => resize.done(file));
      expect(save().props["disabled"], turn).toBe(false);
      expect(save().props["children"], turn).toBe("سجّل التسليم");
    }
  });
});
