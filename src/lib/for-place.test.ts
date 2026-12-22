import { describe, expect, it } from "vitest";

import { forPlaceAr } from "./for-place";

describe("forPlaceAr", () => {
  it("joins the lam to the place as it is written", () => {
    expect(forPlaceAr("سريلانكا")).toBe("لسريلانكا");
    expect(forPlaceAr("السودان")).toBe("للسودان");
    expect(forPlaceAr("اللاذقية")).toBe("للاذقية");
    expect(forPlaceAr("Kandy")).toBe("لـKandy");
  });
});
