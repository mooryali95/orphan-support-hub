import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Text contrast in the hall (WCAG AA, 4.5:1 for body text): the panels' glass sits over a moving
 * 3D scene that axe cannot measure, so the tokens are checked here against the worst backdrop,
 * the glass laid over the scene's brightest colour (ivory). Body text, muted text («mist») and
 * the chips must each clear 4.5:1 there.
 *
 * Past the gate there is one hall, the night one, on every device: the site's theme reaches the
 * gate only, and a rule that reads the theme anywhere else fails here.
 */
const css = readFileSync("src/components/hall/hall.css", "utf8");

type RGB = [number, number, number];
const IVORY: RGB = [246, 239, 226];

function rgba(src: string): { c: RGB; a: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(src.trim());
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return { c: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const m = /rgba?\(([^)]+)\)/.exec(src)!;
  const [r, g, b, a = "1"] = m[1]!.split(",").map((s) => s.trim());
  return { c: [Number(r), Number(g), Number(b)], a: Number(a) };
}
/** the gate, before the scene marks the hall as entered (`data-night`, hall-scene.js) */
const GATE = ".hall:not([data-night])";
const STORED = `html:not(.dark):not(.theme-auto) ${GATE}`;
const SYSTEM = `html.theme-auto ${GATE}`;
const LIGHT_AT = css.indexOf(`${STORED} {`);
/** the night hall's rules (before the light gate) */
const NIGHT = css.slice(0, LIGHT_AT);

type Rule = { selector: string; body: string; media: string };
/** every rule of the sheet, one per selector, with the conditions it sits in */
function rules(src: string): Rule[] {
  const out: Rule[] = [];
  const text = src.replace(/\/\*[\s\S]*?\*\//g, "");
  const media: string[] = [];
  let at = 0;
  for (const m of text.matchAll(/[{}]/g)) {
    const chunk = text.slice(at, m.index).trim();
    at = m.index + 1;
    if (m[0] === "{") {
      media.push(chunk.replace(/\s+/g, " "));
      continue;
    }
    const head = media.pop()!;
    if (head.startsWith("@") || !chunk) continue;
    // a comma inside `:is()` or `:not()` does not end a selector
    for (const selector of head.split(/,(?![^(]*\))/))
      out.push({ selector: selector.trim(), body: chunk, media: media.join(" ") });
  }
  return out;
}
const RULES = rules(css);
/** a rule that reads the site's theme: by a class on the root, by the system's scheme, or by
    asking for light native controls */
const readsTheme = (r: Rule) =>
  /html\b|:root|\.dark|\.light|\.theme-auto|\[data-theme/.test(r.selector) ||
  /prefers-color-scheme/.test(r.media) ||
  /color-scheme:(?!\s*dark\s*(?:;|$))/.test(r.body) ||
  /light-dark\(/.test(r.body);
/** one copy of the light gate: what it declares, by the part of the gate it dresses */
function lightGate(scope: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of RULES) {
    if (!r.selector.startsWith(scope) || /prefers-contrast/.test(r.media)) continue;
    for (const d of r.body.split(";")) {
      const [, name, value] = /^\s*([\w-]+):\s*([\s\S]+)$/.exec(d) ?? [];
      if (name) out.set(`${r.selector.slice(scope.length).trim()} ${name}`.trim(), value!.trim());
    }
  }
  return out;
}
/** the value a token ends on in that part of the sheet (the cascade's last declaration) */
function token(src: string, name: string): string {
  const all = [...src.matchAll(new RegExp(`${name}:\\s*([^;]+);`, "g"))];
  return all[all.length - 1]![1]!;
}
const over = (top: { c: RGB; a: number }, under: RGB): RGB =>
  top.c.map((v, i) => v * top.a + under[i]! * (1 - top.a)) as RGB;
function lum([r, g, b]: RGB): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a: RGB, b: RGB): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("hall text contrast over the scene", () => {
  it("night: body and muted text clear 4.5:1 on the glass", () => {
    // the glass over the scene's brightest colour
    const bg = over(rgba(token(NIGHT, "--glass")), IVORY);
    expect(ratio(rgba(token(NIGHT, "--ivory")).c, bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(over(rgba(token(NIGHT, "--mist")), bg), bg)).toBeGreaterThanOrEqual(4.5);
  });

  for (const [name, scope] of [
    ["the site's light theme", STORED],
    ["a light system", SYSTEM],
  ] as const)
    it(`the gate in ${name}: its text clears 4.5:1 on the card and in the bar`, () => {
      const light = lightGate(scope);
      const ground = rgba(light.get("--night")!).c;
      const card = over(rgba(light.get("#gate > div background")!), ground);
      const chip = over(rgba(light.get(".chip background")!), ground);
      const ink = rgba(light.get("--ivory")!).c;
      for (const bg of [ground, card, chip]) expect(ratio(ink, bg)).toBeGreaterThanOrEqual(4.5);
      // the sample chip, and the donor's chip that says the figures are real (`/hall?me=1`)
      for (const part of [".src", ".brand-mark"]) {
        const gold = rgba(/#[0-9a-f]{6}/i.exec(light.get(`${part} color`)!)![0]).c;
        for (const bg of [ground, card]) expect(ratio(gold, bg), part).toBeGreaterThanOrEqual(4.5);
      }
    });

  it("night: champagne accents clear 4.5:1 on the glass", () => {
    const bg = over(rgba(token(NIGHT, "--glass")), IVORY);
    expect(ratio(rgba(token(NIGHT, "--champagne")).c, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("no text in the night hall is fainter ivory than the mist token", () => {
    const faint = [...NIGHT.matchAll(/\n\s*color:\s*rgba\(246, 239, 226, (0\.\d+)\)/g)].filter(
      (m) => Number(m[1]) < 0.78,
    );
    expect(faint.map((m) => m[0].trim())).toEqual([]);
  });
});

describe("the site's theme stops at the gate", () => {
  it("both copies of the light gate are there, and say the same", () => {
    expect(LIGHT_AT).toBeGreaterThan(0);
    expect(lightGate(STORED).size).toBeGreaterThan(20);
    expect(Object.fromEntries(lightGate(SYSTEM))).toEqual(Object.fromEntries(lightGate(STORED)));
  });

  it("no rule outside the gate reads the theme", () => {
    const reading = RULES.filter(readsTheme);
    expect(reading.length).toBeGreaterThan(20);
    const outside = reading.filter((r) => !r.selector.includes(GATE));
    expect(outside.map((r) => `${r.media} ${r.selector}`.trim())).toEqual([]);
  });

  it("no part of the entered hall is dressed for the light gate", () => {
    // the light copies may touch the gate, the bar and the buttons that stand in them, no more
    const parts = [...lightGate(STORED).keys()].map((k) => k.replace(/ ?[\w-]+$/, ""));
    expect([...new Set(parts)].sort()).toEqual(
      ["", "#gate", "#gate .eyebrow", "#gate > div", "#gate::before", "#hud"]
        .concat([".brand-mark", ".chip", ".chip.exit", ".cta", ".ghost", ".src"])
        .sort(),
    );
  });

  it("the guard sees a light rule written outside the gate", () => {
    const seen = (src: string) =>
      rules(src).filter((r) => readsTheme(r) && !r.selector.includes(GATE)).length;
    expect(seen("html:not(.dark):not(.theme-auto) .hall #panel { color: #2a1218; }")).toBe(1);
    expect(seen("html.theme-auto .hall { --ivory: #2a1218; }")).toBe(1);
    expect(seen("@media (prefers-color-scheme: light) { .hall .lbl { color: #000000; } }")).toBe(1);
    expect(seen(".hall #timeline { color-scheme: light; }")).toBe(1);
    expect(seen(`${STORED} .chip, html.dark .hall .chip { color: #000000; }`)).toBe(1);
    expect(seen(`${STORED} .chip { color: #000000; }`)).toBe(0);
  });

  it("the scene marks the hall as entered at the press, before anything of it is drawn", () => {
    const scene = readFileSync("src/components/hall/hall-scene.js", "utf8");
    const enter = scene.slice(scene.indexOf("function enterHall("));
    const mark = enter.indexOf('root.dataset.night = ""');
    expect(mark).toBeGreaterThan(0);
    expect(mark).toBeLessThan(enter.indexOf("tween."));
    // the notice of a lost picture is the night hall's too, even over a light gate
    const lost = scene.slice(scene.indexOf('"webglcontextlost"'));
    expect(lost.slice(0, lost.indexOf("\n  });"))).toContain('root.dataset.night = ""');
    // and nothing in the scene or the page takes the mark back or reads the theme by itself
    expect(scene).not.toMatch(/delete root\.dataset\.night|removeAttribute\("data-night"\)/);
    expect(scene).not.toMatch(/prefers-color-scheme|theme-auto|classList\.contains\("dark"\)/);
  });
});
