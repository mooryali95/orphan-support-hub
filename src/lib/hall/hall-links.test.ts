/**
 * حارس: لا رابط إلى القاعة من صفحةٍ حقيقية بلا وضعٍ صريح (live=1 أو me=1 أو try=1)، فلا يحمل
 * رابطٌ عارٍ زائرَ الرحلة الحقيقية إلى التجربة إن تغيّر الافتراض يوماً. ملفّات التجربة
 * (trial.manifest.json) خارج هذا الحارس: روابطها تحمل try=1 من `useTryHallSearch` أو نصّاً.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const manifest = JSON.parse(readFileSync(join(ROOT, "trial.manifest.json"), "utf8")) as {
  files: string[];
};
const globRe = (g: string) =>
  new RegExp(
    "^" +
      g
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*\//g, "(?:.*/)?")
        .replace(/\*\*/g, ".*")
        .replace(/\*/g, "[^/]*") +
      "$",
  );
const TRIAL = manifest.files.map(globRe);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

const SOURCES = walk(join(ROOT, "src"))
  .map((p) => relative(ROOT, p))
  .filter((p) => /\.(tsx?|js)$/.test(p) && !/\.(test|d)\.ts$/.test(p))
  .filter((p) => !TRIAL.some((re) => re.test(p)));

/** the hall's own files and the route plumbing name the path without linking a visitor to it */
const PLUMBING = [
  /^src\/routeTree\.gen\.ts$/,
  /^src\/lib\/hall\//,
  /^src\/routes\/hall\.(lazy\.)?tsx$/,
  /^src\/lib\/security-headers\.ts$/,
  /^src\/routes\/__root\.tsx$/,
];
const MODE = /\b(live|me|try)(=|: )1\b|\bhallSearch\b/;

describe("روابط القاعة من الصفحات الحقيقية تحمل وضعها", () => {
  it("كلّ رابطٍ إلى /hall خارج ملفّات التجربة يحمل live=1 أو me=1 أو try=1", () => {
    const bad: string[] = [];
    for (const f of SOURCES.filter((p) => !PLUMBING.some((re) => re.test(p)))) {
      readFileSync(join(ROOT, f), "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\*|\/\/|\/\*)/.test(line)) return;
          if (!/["'`]\/hall(?![\w/-])/.test(line)) return;
          // the map/hall switch builds its query from `trial`: checked below
          if (f === "src/components/support/MapHallSwitch.tsx" && line.includes("q.toString()"))
            return;
          if (!MODE.test(line)) bad.push(`${f}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(bad).toEqual([]);
    expect(read("src/components/support/MapHallSwitch.tsx")).toContain(
      'q.set(trial ? "try" : "live", "1")',
    );
  });

  it("روابط «لوحة الانتظار» إلى القاعة تسمّي وضعها (try=1 في التجربة، live=1 في الحقيقيّ)", () => {
    expect(SOURCES).toContain("src/lib/board/link-state.ts");
    expect(SOURCES).toContain("src/components/board/WaitingBoard.tsx");
    const board = read("src/lib/board/link-state.ts");
    expect(board).toContain("`/hall?try=1&${rest}`");
    expect(board).toContain("`/hall?live=1&${rest}`");
    // the shared board takes its hall link from the page, which names its own mode
    expect(read("src/components/board/WaitingBoard.tsx")).not.toMatch(/["'`]\/hall/);
    // the trial's board names try=1 (gone with the trial, `trial:remove`)
    const tryBoard = "src/components/try/board/TryWaitingBoard.tsx";
    if (existsSync(join(ROOT, tryBoard))) expect(read(tryBoard)).toContain("trial: true");
  });

  it("المسح يرى الروابط المعروفة ويستثني ملفّات التجربة", () => {
    expect(SOURCES).toContain("src/components/support/SupportSheet.tsx");
    expect(SOURCES).toContain("src/components/map/WorldMap.tsx");
    expect(SOURCES).not.toContain("src/components/try/TryHeader.tsx");
    expect(read("src/components/support/SupportSheet.tsx")).toContain("/hall?live=1&c=");
  });
});
