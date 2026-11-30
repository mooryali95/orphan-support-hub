import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(__dirname, "../..", p), "utf8");

describe("«اليوم» للإدارة في العرض", () => {
  const trial = read("components/try/TryVerification.tsx");
  const today = trial.slice(trial.indexOf("export function TryAdminToday"));
  const todayBody = today.slice(0, today.indexOf("export function", 10));
  const header = read("components/try/TryRoleHeader.tsx");
  const admin = read("routes/try.admin.lazy.tsx");
  const tiles = read("components/admin/today/TodayTiles.tsx");
  const copy = read("components/admin/today/copy.ts");
  const queue = read("components/admin/today/TodayQueue.tsx");

  it("إشعار عيّنةٍ واحدٌ مختصر بلا شارةٍ مكرّرة، مطويٌّ على الهاتف", () => {
    // the one notice is the role header's (sample prop); the queue adds none of its own
    expect(todayBody).not.toContain("TrySampleNotice");
    expect(admin).toMatch(/<TryRoleHeader[^>]*sample=\{t\.sample\}/);
    expect(header).toMatch(/<details[\s\S]*<summary/);
    expect(header).not.toContain("<strong>");
  });

  it("الأرقام محايدة ونقطة الحالة وحدها ملوّنة", () => {
    expect(tiles).not.toMatch(/tone: "text-/);
    expect(tiles).toContain("data-tile-dot");
    expect(tiles).toMatch(/text-foreground[^"]*text-2xl/);
  });

  it("كلّ مربّعٍ يحمل «محاكاة» داخله في العرض", () => {
    expect(tiles).toMatch(/demo && \(\s*<span\s+data-tile-sample/);
    expect(copy).toContain('sample: "محاكاة"');
    expect(copy).toContain('sample: "Simulated"');
  });

  it("الطابور قبل المؤشّرات على الهاتف في العرض وحده", () => {
    expect(todayBody).toContain("queueFirstOnPhone");
    expect(queue).toMatch(/queueFirstOnPhone = false/);
    expect(queue).toContain("order-last mt-8 sm:order-none sm:mt-0");
  });
});
