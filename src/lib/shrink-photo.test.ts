import { describe, expect, it } from "vitest";

import { fitWithin, shrinkPhoto } from "@/lib/shrink-photo";

describe("صورة الإيصال قبل رفعها", () => {
  it("الضلع الأطول 2000، والنسبة محفوظة، والصغيرة لا تُكبَّر", () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 2000, h: 1500 });
    expect(fitWithin(3000, 4000)).toEqual({ w: 1500, h: 2000 });
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
    expect(fitWithin(9000, 2)).toEqual({ w: 2000, h: 1 });
  });

  it("ما لا يُصغَّر يبقى كما هو: ملفّ PDF، أو متصفّحٌ لا يعرف", async () => {
    const pdf = new File(["x"], "a.pdf", { type: "application/pdf" });
    expect(await shrinkPhoto(pdf)).toBe(pdf);
    const png = new File(["x"], "a.png", { type: "image/png" });
    expect(await shrinkPhoto(png)).toBe(png);
  });
});
