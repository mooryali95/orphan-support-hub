import { describe, expect, it } from "vitest";

import { countLines, TRANSFERS_COPY as COPY } from "@/components/admin/transfers/copy";
import { ORG_TRANSFERS_COPY as ORG } from "@/components/org/transfers/copy";
import { childrenIn, type BatchLine } from "@/lib/transfers";

/** عثمان بشهرين وأمينة وإبراهيم: أربعة أسطرٍ وثلاثة أطفال، والعدد يقول ما يعدّه. */
const line = (id: string, child: string) => ({ id, child }) as BatchLine;
const LINES = [line("a", "عثمان"), line("b", "عثمان"), line("c", "أمينة"), line("d", "إبراهيم")];
const refs = (codes: string[]) =>
  Object.fromEntries(LINES.map((l, i) => [l.id, { code: codes[i]! }]));

describe("ما يُعدّ في قائمة التحويل", () => {
  it("طفلٌ بشهرين طفلٌ واحد، واسمان متشابهان برمزين طفلان", () => {
    expect(childrenIn(LINES, refs(["LK-2", "LK-2", "LK-1", "LK-4"]))).toBe(3);
    expect(childrenIn(LINES, refs(["LK-2", "LK-9", "LK-1", "LK-4"]))).toBe(4);
    expect(childrenIn(LINES, {})).toBe(3);
  });

  it("العنوان يسمّي الأشهر، ومعها الأطفال حين يختلفون", () => {
    const ar = (n: number, kids: number) => COPY.ar.linesTitle(countLines(COPY.ar, n, kids));
    const en = (n: number, kids: number) => COPY.en.linesTitle(countLines(COPY.en, n, kids));
    expect(ar(4, 3)).toBe("القائمة (4 أشهر كفالة، 3 أطفال)");
    expect(en(4, 3)).toBe("The list (4 months of sponsorship, 3 children)");
    expect(ar(3, 3)).toBe("القائمة (3 أطفال)");
    expect(en(1, 1)).toBe("The list (1 child)");
    expect(countLines(COPY.ar, 2, 1)).toBe("شهرا كفالة، طفلٌ واحد");
  });

  // لا يعرف الملخّص والعدّ الجاري كم طفلاً: لا يقولان «أطفال» عن أشهرٍ أو تسليمات.
  it("وما لا يُعرف أطفالُه لا يُسمّى أطفالاً", () => {
    for (const n of [1, 2, 4, 12, 100]) {
      const said = [
        COPY.ar.lines(n),
        COPY.ar.handovers(n),
        COPY.ar.waitCount(n),
        COPY.ar.leftCount(n),
        COPY.ar.toConfirm(n),
        COPY.ar.waitingFamily(n),
        ORG.ar.left(n),
        ORG.ar.kept(n),
        COPY.en.lines(n),
        COPY.en.handovers(n),
        COPY.en.waitCount(n),
        COPY.en.leftCount(n),
        COPY.en.toConfirm(n),
        COPY.en.waitingFamily(n),
        ORG.en.left(n),
        ORG.en.kept(n),
      ];
      expect(said.filter((s) => /طفل|أطفال|child/.test(s))).toEqual([]);
    }
  });
});
