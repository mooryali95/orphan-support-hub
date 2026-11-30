import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * حرّاس الأساس والثقة: ألوان الواجهة من رموز المنتج وحدها، وختم التوثيق لا يقع على سجلٍّ
 * نموذجيٍّ أو فارغ، وكلّ لوحةٍ محاكاة في القاعة تحمل شارة «بيانات نموذجية».
 */
const ROOT = join(__dirname, "..", "..");
const SRC = join(ROOT, "src");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const rel = (p: string) => relative(ROOT, p).split("\\").join("/");
const SOURCES = walk(SRC)
  .filter((p) => /\.(tsx?|jsx?)$/.test(p) && !/\.test\.tsx?$/.test(p))
  .map(rel);
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

const PALETTE =
  /\b(?:bg|text|border(?:-[trblxyse])?|ring|ring-offset|fill|stroke|from|via|to|outline|divide|shadow|decoration|accent|caret|placeholder)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-(?:50|[1-9]00|950)\b/g;

/** files that may name a raw palette colour, each with its reason; keep it short */
const PALETTE_ALLOW: Record<string, string> = {};

describe("ألوان الواجهة", () => {
  it("لا صنف لونٍ خامٍ من لوحة Tailwind خارج القائمة المسموحة", () => {
    const hits = SOURCES.filter((p) => !(p in PALETTE_ALLOW)).flatMap((p) =>
      (read(p).match(PALETTE) ?? []).map((m) => `${p}: ${m}`),
    );
    expect(hits).toEqual([]);
  });

  it("القائمة المسموحة لا تحمل ملفّاً نظيفاً", () => {
    const stale = Object.keys(PALETTE_ALLOW).filter((p) => !(read(p).match(PALETTE) ?? []).length);
    expect(stale).toEqual([]);
  });
});

/** every file that renders the seal, with the guard that keeps it off sample and empty records */
const SEAL_GUARDS: Record<string, RegExp> = {
  "src/components/orphans/VerificationBadge.tsx": /if \(!data\) return null;/,
  "src/components/admin/console/VerificationBadge.tsx": /\{v && <VerifiedSeal/,
  "src/components/sponsorship/AnnualStatement.tsx":
    /const sealed = !sample && !loading && !failed && st\.children\.length > 0;[\s\S]*\{sealed && <VerifiedSeal/,
  "src/components/sponsorship/MonthlyLetter.tsx":
    /const sealed = letterSealed\(letter, sample\);[\s\S]*\{sealed && <VerifiedSeal/,
  // a moment seals only through presentMoment, which never seals a sample
  "src/components/kit/MomentCard.tsx": /p\.seal && <VerifiedSeal/,
  "src/components/sponsorship/SponsorshipJourney.tsx": /"delivered" \? \(\s*<VerifiedSeal/,
  // the trust centre's heading names the seal itself, on no record
  "src/components/admin/trust/TrustCenter.tsx": /<h2[\s\S]*<VerifiedSeal sheen size="md" \/>/,
  // the trust line explains what the seal means; on a child file it takes that file as its subject,
  // and beside a link into sample data it carries no seal
  "src/components/brand/TrustLine.tsx":
    /\{seal && \(\s*<VerifiedSeal\s+level="primary"\s+size="xs"[^>]*?subject[^>]*\/>\s*\)\}\s*\{c\.line\}/,
};

describe("ختم التوثيق", () => {
  const rendering = SOURCES.filter((p) => /<VerifiedSeal\b/.test(read(p)));

  it("كلّ موضعٍ يرسم الختم معروفٌ وله حارسه", () => {
    expect([...rendering].sort()).toEqual(Object.keys(SEAL_GUARDS).sort());
    for (const [p, guard] of Object.entries(SEAL_GUARDS)) expect(read(p), p).toMatch(guard);
  });

  it("لا يظهر الختم في التجربة ولا على بياناتها النموذجية", () => {
    const trial = rendering.filter((p) =>
      /^src\/(routes\/try[.\w$-]*\.tsx|components\/try\/|lib\/try-|lib\/hall\/trial)/.test(p),
    );
    expect(trial).toEqual([]);
    expect(read("src/components/hall/hall-scene.js")).not.toMatch(/verified-seal|VerifiedSeal/);
  });
});

describe("لوحات القاعة المحاكاة", () => {
  const lines: string[] = read("src/components/hall/hall-scene.js").split("\n");
  const CHIP = /\b(?:T|X)\.sample\b|\bSAMPLE(?:_CHIP)?\b/;

  it("كلّ لوحةٍ أو شاشة أثرٍ تحمل شارة البيانات النموذجية، إلا عالم الكافل الحقيقي", () => {
    const missing: string[] = [];
    lines.forEach((line, i) => {
      if (!/\bshow(?:Panel|Impact)\(/.test(line) || /function show/.test(line)) return;
      let start = i;
      while (start > 0 && !/^\s{2,4}(?:async )?function \w+/.test(lines[start] ?? "")) start--;
      const name = /function (\w+)/.exec(lines[start] ?? "")?.[1] ?? "?";
      if (name === "donorWorld") return; // the donor's own real figures, never sample ones
      if (name === "story") return; // its head comes from its callers, checked below
      if (!CHIP.test(lines.slice(start, i + 60).join("\n"))) missing.push(`${name}:${i + 1}`);
    });
    expect(missing).toEqual([]);
  });

  it("كلّ رأسٍ يُمرَّر إلى قصّة الأثر يبدأ بالشارة", () => {
    const calls = lines.flatMap((line, i) =>
      /\bstory\(/.test(line) && !/function story/.test(line)
        ? [lines.slice(i, i + 3).join("\n")]
        : [],
    );
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call).toContain("${SAMPLE_CHIP}");
  });

  it("الشارة نصّ النسخة نفسها: «بيانات نموذجية» و«Sample data»", () => {
    const live = read("src/lib/hall/live.ts");
    expect(live).toContain('sample: "بيانات نموذجية"');
    expect(live).toContain('sample: "Sample data"');
  });
});
