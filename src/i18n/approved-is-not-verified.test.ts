import { describe, expect, it } from "vitest";

import catalog from "@/i18n/catalog.json";

/**
 * الاعتماد غير التحقّق: كلّ ملفٍّ منشور اعتمدته الإدارة، وكثيرٌ منه ما زال «قيد التحقق». فلا نصّ
 * عامٌّ يسمّي الملفّات كلّها موثّقة؛ يقول ذلك ختمُ الملفّ نفسه (`VerificationBadge`) حين يصحّ.
 */
const entries = Object.entries(
  (catalog as unknown as { entries: Record<string, { ar?: string; en?: string; file: string }> })
    .entries,
);
const plain = (s = "") => s.replace(/[\u064B-\u0652]/g, "");
const AR = /ملف(ات)?( الأيتام| الأطفال)? (ال)?موثق/;
const EN = /verified (orphan |child )?(files?|records?|profiles?)\b|documented files?\b/i;

/** شعارٌ من نصوص المالك، وخطوةٌ في جولة التجربة عن ملفّ عيّنةٍ تمّ التحقّق منه. */
const OWNED = new Set(["config/brand.slogan", "routes/try.cycle.published"]);

describe("ملفٌّ معتمد لا يُسمّى موثّقاً", () => {
  it("لا نصّ خارج الإدارة يصف الملفّات كلّها بأنها موثّقة، باللغتين", () => {
    expect(entries.length).toBeGreaterThan(5000);
    const bad = entries
      .filter(([k, v]) => !OWNED.has(k) && !v.file.includes("/admin/"))
      .filter(([, v]) => AR.test(plain(v.ar)) || EN.test(v.en ?? ""))
      .map(([k]) => k);
    expect(bad).toEqual([]);
  });
});
