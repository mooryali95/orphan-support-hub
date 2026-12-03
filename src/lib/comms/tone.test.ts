import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { TONE_RULES, checkTone, normalizeTone } from "./tone";

const SQL = readFileSync("supabase/migrations/20261225102000_contact_center_templates.sql", "utf8");

const phrases = (texts: string[]) => checkTone(...texts).map((f) => f.phrase);

describe("tone checker", () => {
  it("mirrors cc_tone_rules phrase by phrase, in order", () => {
    const rows = [...SQL.matchAll(/^\s*\((\d+), '((?:[^']|'')+)', '([a-z]+)'\)[,;]$/gm)].map(
      (m) => ({ ord: Number(m[1]), phrase: (m[2] ?? "").replace(/''/g, "'"), category: m[3] }),
    );
    expect(rows.map((r) => ({ phrase: r.phrase, category: r.category }))).toEqual(
      TONE_RULES.map((r) => ({ phrase: r.phrase, category: r.category })),
    );
    expect(rows.map((r) => r.ord)).toEqual(rows.map((_, i) => i + 1));
  });

  it("stores every phrase already normalized", () => {
    for (const r of TONE_RULES) expect(normalizeTone(r.phrase)).toBe(r.phrase);
  });

  it("flags Arabic pressure despite diacritics, hamza and taa marbuta", () => {
    expect(phrases(["تبرّعْ الآن، إنها الفُرصة الأخيرة!"])).toEqual(["الفرصه الاخيره"]);
    expect(phrases(["عارٌ عليك، سيموت الطفل"])).toEqual(["عار عليك", "سيموت"]);
    expect(phrases(["حياة هذا الطفل بين يديك"])).toEqual(["بين يديك"]);
    expect(phrases(["أماكن محدودة، لم يبقَ إلا ثلاثة"])).toEqual(["اماكن محدوده", "لم يبق الا"]);
  });

  it("flags English pressure regardless of case and curly apostrophes", () => {
    expect(phrases(["ACT NOW", "Don’t wait"])).toEqual(["act now", "don't wait"]);
    expect(phrases(["Shame on those who scroll past a starving child"])).toEqual([
      "shame on",
      "starving child",
    ]);
    expect(phrases(["Only a few   left!"])).toEqual(["only a few left"]);
  });

  it("lets honest, calm copy through", () => {
    expect(
      checkTone(
        "شكراً لك، وصل دعمك إلى سريلانكا وهذا تقرير قصير عن أثره.",
        "Thank you. Your support reached Sri Lanka, and here is a short note on its effect.",
        "يمكنك إيقاف هذه الرسائل في أي وقت.",
      ),
    ).toEqual([]);
  });

  it("reports the category for each flag", () => {
    expect(checkTone("countdown")).toEqual([{ phrase: "countdown", category: "urgency" }]);
  });
});
