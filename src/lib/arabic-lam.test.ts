import { describe, expect, it } from "vitest";

import { lam } from "./arabic-lam";

describe("«لـ» قبل اسم المكان", () => {
  it("تتّصل بالاسم، وتسقط ألف التعريف", () => {
    expect(lam("مصر")).toBe("لمصر");
    expect(lam("السودان")).toBe("للسودان");
    expect(lam("المملكة العربية السعودية")).toBe("للمملكة العربية السعودية");
    expect(lam("اللاذقية")).toBe("للاذقية");
    expect(lam("ألبانيا")).toBe("لألبانيا");
    expect(lam("إندونيسيا")).toBe("لإندونيسيا");
  });
});
