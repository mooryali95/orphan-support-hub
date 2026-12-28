import { describe, expect, it } from "vitest";

import catalog from "@/i18n/catalog.json";

/**
 * لا مكان لطلبٍ عند طفلٍ: لأن غيره كفله، أو حجزه ولم يدفع بعد، أو لأن صاحب الطلب نفسه دفع له ضيفاً. والحكم واحد
 * والنصّ واحد، فلا يقول إن غيره سبقه أو كفله. ويُقال «محفوظٌ لك» ما دام محفوظاً، لا سبباً مكتوباً لدفعةٍ مضت.
 */
const entries = Object.entries(
  (catalog as unknown as { entries: Record<string, { ar?: string; en?: string; file: string }> })
    .entries,
);
const plain = (s = "") => s.replace(/[\u064B-\u0652]/g, "");
const AR = /سبقك|سبق صاحبه غيره|كفل الطفل قبل|لكافل غيرك|لم يعد هذا الطفل متاحا|محفوظ بالأولى/;
const EN =
  /someone else (had )?(already )?(reached|sponsored)|another sponsor('s| (reached|now|has|had))|held for another|(reached|got to) (this|the) child first|no longer available when|sponsored before (this|your) payment|is kept by the/i;

describe("المحجوز لا يُقال إنه مكفول", () => {
  it("لا نصّ يقول إن غيره سبقه إلى الطفل أو كفله، باللغتين", () => {
    expect(entries.length).toBeGreaterThan(5000);
    const bad = entries
      .filter(([, v]) => AR.test(plain(v.ar)) || EN.test(v.en ?? ""))
      .map(([k]) => k);
    expect(bad).toEqual([]);
  });
});
