import { describe, expect, it } from "vitest";

import { contextFields } from "./context-fields";

const LABELS = {
  status: "الحالة",
  created_at: "أُنشئ",
  via: "القناة",
  kind: "النوع",
  target_type: "الهدف",
  country_code: "الدولة",
  country: "البلد",
  amount: "المبلغ",
  currency: "العملة",
  entity_type: "الصفة",
  role: "الدور",
  period: "الفترة",
  proposed: "المقترح",
  published: "المنشور الآن",
  metrics: "المؤشّرات",
  needs_text: "نصوص الاحتياج",
  city: "المدينة",
  story: "القصّة",
};
const plain = (v: string) => v.replace(/[\u2066-\u2069\u200e\u200f]/g, "");
const read = (ctx: Record<string, unknown>, locale: "ar" | "en" = "ar") =>
  Object.fromEntries(contextFields(ctx, LABELS, locale).map(([k, v]) => [k, plain(v)]));

describe("لوح القرار يُقرأ كلماتٍ لا رموزاً", () => {
  it("التعهّد: نوعه وهدفه ودولته ومبلغه بعملته وتاريخه", () => {
    const pledge = {
      kind: "in_kind",
      target_type: "country",
      country_code: "SN",
      amount: 250,
      currency: "USD",
      status: "pending",
      created_at: "2026-12-23T11:32:32.262016+00:00",
      secret: "x",
    };
    const got = read(pledge);
    expect(got).toMatchObject({
      النوع: "تبرع عيني",
      الهدف: "لدولة",
      الدولة: "السنغال",
      الحالة: "ينتظر القرار",
      أُنشئ: "23/12/2026",
    });
    expect(got["المبلغ"]).toMatch(/^250\s\$$/);
    expect(got["العملة"]).toBeUndefined();
    expect(Object.values(got).join(" ")).not.toMatch(/in_kind|pending|USD|T11|\bSN\b|x/);
    expect(read(pledge, "en")["الدولة"]).toBe("Senegal");
  });

  it("تعديل الملفّ سطرٌ لكلّ حقل، والخالي يُقال إنه فارغ، لا أقواسٌ ولا null", () => {
    const got = read({
      via: "session",
      proposed: { city: "تياس", story: "تحبّ القراءة" },
      published: { city: null, story: null },
      needs_text: [{ category: "education", title: "حقيبة", notes: "للعام الجديد", amount: 20 }],
    });
    expect(got["المقترح"]).toBe("المدينة: تياس\nالقصّة: تحبّ القراءة");
    expect(got["المنشور الآن"]).toBe("المدينة: فارغ\nالقصّة: فارغ");
    expect(got["نصوص الاحتياج"]).toBe("حقيبة: للعام الجديد");
    expect(got["القناة"]).not.toBe("session");
  });

  it("الصفة والدور والشهر والمؤشّرات، وما كُتب بيد صاحبه يبقى كما كتبه", () => {
    const got = read({
      entity_type: "foundation",
      role: "mentor",
      period: "2026-11",
      metrics: { حقائب: 120 },
      country: "السعودية",
    });
    expect(got).toEqual({
      الصفة: "مؤسسة",
      الدور: "المرشد",
      الفترة: "نوفمبر 2026",
      المؤشّرات: "حقائب: 120",
      البلد: "السعودية",
    });
    expect(read({ role: "معلّم القرآن", period: "الربع الأوّل" })).toEqual({
      الدور: "معلّم القرآن",
      الفترة: "الربع الأوّل",
    });
  });
});
