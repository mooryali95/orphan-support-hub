import { describe, expect, it } from "vitest";

import { forPlaceAr } from "./for-place";

describe("forPlaceAr", () => {
  it("joins the lam to the place as it is written", () => {
    expect(forPlaceAr("سريلانكا")).toBe("لسريلانكا");
    expect(forPlaceAr("السودان")).toBe("للسودان");
    expect(forPlaceAr("اللاذقية")).toBe("للاذقية");
    expect(forPlaceAr("المملكة العربية السعودية")).toBe("للمملكة العربية السعودية");
    expect(forPlaceAr("ألبانيا")).toBe("لألبانيا");
    expect(forPlaceAr("إندونيسيا")).toBe("لإندونيسيا");
    expect(forPlaceAr("Kandy")).toBe("لـKandy");
  });
});
