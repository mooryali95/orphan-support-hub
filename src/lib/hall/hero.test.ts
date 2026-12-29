import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../../..", p), "utf8");
const PAGE = read("src/routes/hall.lazy.tsx");
const CSS = read("src/components/hall/hall.css");
const gate = PAGE.slice(PAGE.indexOf('id="gate"'), PAGE.indexOf('<div id="hint" />'));
/** the hero finish block: the last word of the stylesheet on the gate */
const FINISH = CSS.slice(CSS.indexOf("hero finish"));

describe("واجهة القاعة: الإطار الأوّل ثابت وواضح", () => {
  it("لا قرص لعلامة المنصّة في الواجهة: العلامة في الشريط وحده، بـKahataynMark المشترك", () => {
    expect(PAGE).not.toMatch(/MarkStage|MARK2_|className="mark"/);
    // owner decision: the gate's title lockup carries the shared compact mark once, no disc
    expect(gate.match(/<KahataynMark/g)).toHaveLength(1);
    expect(gate).toContain('<KahataynMark compact tone="current" className="gate-lockup-mark"');
    expect(PAGE).toContain("<KahataynMark compact");
    expect(PAGE).toContain("mark: null");
  });

  it("زرّ الدخول مفعّل من أوّل لحظة، والانتظار بـaria-busy وسطر حالة", () => {
    expect(gate).not.toMatch(/\sdisabled=\{/);
    expect(gate).toContain("aria-busy=");
    expect(gate).toContain("aria-disabled=");
    expect(gate).toContain('role="status"');
    expect(PAGE).not.toContain("تُجهَّز القاعة…");
  });

  it("السطر العلوي صفٌّ مستقلّ فوق العنوان بفراغ، بلا تموضعٍ مطلق", () => {
    expect(gate.indexOf("data-hall-eyebrow")).toBeLessThan(gate.indexOf("<h1"));
    const eyebrow = FINISH.slice(FINISH.indexOf(".hall #gate .eyebrow {"));
    const rule = eyebrow.slice(0, eyebrow.indexOf("}"));
    expect(rule).toContain("display: block");
    expect(rule).toContain("position: static");
    expect(rule).toMatch(/margin: 0 0 \d+px/);
    expect(FINISH).toMatch(/animation: none/);
  });

  it("مقدّمة واحدة بشارة عيّنة واحدة من live.ts، ولا تسمية «الوضع التجريبي» سائبة", () => {
    expect(gate.match(/<p /g)?.length).toBe(4); // eyebrow, the one line lede, status and the unsupported line (the intro is built above the gate)
    expect(gate.match(/data-hall-sample/g)).toBeNull(); // the header carries the one chip
    expect(PAGE.match(/data-hall-sample/g)?.length).toBe(1);
    expect(PAGE).toContain("copyOf(HALL_LIVE_COPY, locale).sample");
    expect(PAGE).not.toContain(`"الوضع التجريبي"`);
    expect(PAGE).not.toContain("liveTag");
  });

  it("سطر المالك من مكوّنات OwnerLockup، في الوسط", () => {
    // owner decision: the hero carries WAMY's plate beside the shared product mark, hidden below sm
    expect(gate).toContain("<OwnerLogoPlate");
    expect(gate.indexOf("<OwnerLogoPlate")).toBeLessThan(gate.indexOf("<KahataynMark"));
    expect(FINISH).toMatch(
      /max-width: 639px\)\s*\{\s*\.hall #gate \.gate-lockup \{\s*display: none;/,
    );
    expect(gate).toContain("<OwnerLine");
    expect(gate).not.toContain("brand.ownerLine");
    expect(FINISH).toMatch(/\.gate-owner-line \{[^}]*text-align: center/);
  });

  it("البوّابة وحدها تتبع سمة الموقع، والنصّ الذهبي بالحبر المعتمد لا بالشمبانيا", () => {
    expect(FINISH).toContain("html:not(.dark):not(.theme-auto) .hall:not([data-night]) {");
    expect(FINISH).toMatch(
      /@media \(prefers-color-scheme: light\) \{\s*html\.theme-auto \.hall:not\(\[data-night\]\) \{/,
    );
    expect(FINISH).toContain("var(--gold-ink");
    expect(FINISH).toMatch(/\.gate-net \{\s*color: var\(--ivory\) !important;/);
    expect(FINISH).not.toMatch(/color: var\(--champagne\)/);
  });
});
