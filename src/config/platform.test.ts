import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { hallEntryHref, isTrial, showTrialLink, SPONSOR_ENTRY } from "./platform";

const read = (p: string) => readFileSync(join(__dirname, "../..", p), "utf8");

describe("وضع المنصّة", () => {
  it("التجربة: بابها ظاهرٌ مرّةً واحدة، والقاعة قاعة التجربة", () => {
    expect(isTrial("trial", true)).toBe(true);
    expect(showTrialLink("trial", true, true)).toBe(false);
    expect(hallEntryHref(true)).toBe("/hall?try=1");
  });

  it("الحقيقي: التجربة رابطٌ هادئ إن أُبقيت", () => {
    expect(showTrialLink("live", true, true)).toBe(true);
    expect(showTrialLink("live", false, true)).toBe(false);
  });

  it("بعد حذف التجربة: لا رابط إليها ولو بقي الوضع trial", () => {
    expect(isTrial("trial", false)).toBe(false);
    expect(showTrialLink("live", true, false)).toBe(false);
    expect(hallEntryHref(false)).toBe("/hall?live=1");
  });
});

describe("«اكفل يتيمًا»: اسمٌ واحد بوجهةٍ واحدة", () => {
  it("وجهته الدليل الحقيقي في كلّ الأوضاع", () => {
    expect(SPONSOR_ENTRY).toBe("/orphans");
  });

  it("زرّ الرأس وزرّ الواجهة يأخذان الوجهة من الثابت نفسه، لا رابطاً مكتوباً", () => {
    // الزرّ هو ما يحمل النصّ: كلّ رابطٍ نصّه `c.sponsor` يقود إلى SPONSOR_ENTRY وحده.
    for (const [file, times] of [
      ["src/components/SiteHeader.tsx", 2],
      ["src/routes/index.tsx", 1],
    ] as const) {
      const links = [
        ...read(file).matchAll(/<Link\s+to=(\{[^}]*\}|"[^"]*")[^>]*>\s*\{c\.sponsor\}/g),
      ];
      expect(links.length, file).toBe(times);
      expect([...new Set(links.map((m) => m[1]))], file).toEqual(["{SPONSOR_ENTRY}"]);
    }
  });

  it("باب التجربة في الصفحة الأولى يقول «جرّب» ولا يقول «اكفل»", () => {
    const home = read("src/routes/index.tsx");
    const tryIt = /tryIt: "([^"]+)"/.exec(home)?.[1] ?? "";
    expect(tryIt).toMatch(/جرّب/);
    expect(tryIt).not.toMatch(/اكفل/);
  });
});
