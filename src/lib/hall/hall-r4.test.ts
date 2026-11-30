import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../../..", p), "utf8");
const CSS = read("src/components/hall/hall.css");
const PAGE = read("src/routes/hall.lazy.tsx");
const R4 = CSS.slice(CSS.indexOf("round 4"));

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const l = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * l[0]! + 0.7152 * l[1]! + 0.0722 * l[2]!;
};
const ratio = (a: string, b: string) => {
  const x = Math.max(lum(a), lum(b));
  const y = Math.min(lum(a), lum(b));
  return (x + 0.05) / (y + 0.05);
};

describe("hall round 4", () => {
  it("one sample chip in the hall page, in the header, sized to its text", () => {
    expect(PAGE.match(/data-hall-sample/g)?.length).toBe(1);
    expect(R4).toMatch(/\.brand-mark\.src \{[^}]*width: max-content/);
  });

  it("light tokens keep the owner line and the exit pill at 4.5:1 or more", () => {
    expect(R4).toContain("--hall-owner-ink: #2a1218");
    expect(ratio("#2a1218", "#fffcf7")).toBeGreaterThanOrEqual(4.5);
    const pill = /--hall-pill-bg: (#[0-9a-f]{6})/.exec(R4)?.[1] ?? "";
    expect(ratio("#ffffff", pill)).toBeGreaterThanOrEqual(4.5);
    expect(ratio("#f6efe2", "#18070c")).toBeGreaterThanOrEqual(4.5); // dark default
    expect(R4).toMatch(/forced-colors: active[\s\S]*CanvasText/);
    expect(R4).toContain("prefers-contrast: more");
  });

  it("the gate is centred with equal padding, and the timeline controls are 44px", () => {
    expect(R4).toContain("padding-top: calc(env(safe-area-inset-top, 0px) + 56px)");
    expect(R4).toContain("padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 56px)");
    expect(R4).toMatch(/#tlRange \{\s*min-height: 44px/);
  });
});
