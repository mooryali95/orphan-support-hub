import { describe, expect, it } from "vitest";

import { OPEN_OVERLAY_SELECTOR, overlayOpenIn } from "./overlay-open";

describe("overlayOpenIn", () => {
  it("asks for open dialogs and drawers only", () => {
    expect(OPEN_OVERLAY_SELECTOR).toContain('[role="dialog"][data-state="open"]');
    expect(OPEN_OVERLAY_SELECTOR).toContain('[data-vaul-drawer][data-state="open"]');
    const root = (hit: boolean) =>
      ({ querySelector: () => (hit ? {} : null) }) as unknown as ParentNode;
    expect(overlayOpenIn(root(true))).toBe(true);
    expect(overlayOpenIn(root(false))).toBe(false);
  });
});
