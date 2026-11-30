import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LocaleProvider } from "@/lib/locale";

import { CountUp, formatCount } from "./CountUp";
import { FileArrival } from "./FileArrival";

const ssr = (locale: string, value: number) =>
  renderToString(
    createElement(LocaleProvider, { locale, children: createElement(CountUp, { value }) }),
  );

describe("أرقام الأثر (CountUp)", () => {
  it("الخادم يعرض القيمة النهائية بأرقامٍ هندية في العربية", () => {
    const html = ssr("ar", 1284);
    expect(html).toContain(formatCount(1284, "ar"));
    expect(formatCount(1284, "ar")).toMatch(/[٠-٩]/);
    expect(html).toContain("<bdi");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('class="sr-only"');
  });

  it("العرض محجوزٌ بالـch من القيمة النهائية (لا إزاحة)", () => {
    const final = formatCount(1284, "en");
    expect(ssr("en", 1284)).toContain(`min-width:${final.length}ch`);
  });

  it("الرقم نصٌّ واحد، لا عنصر لكلّ خانة", () => {
    const html = ssr("ar", 98765);
    expect(html.match(/<span/g)).toHaveLength(2);
  });
});

describe("وصول ملف الكفالة (FileArrival)", () => {
  const render = (sample: boolean) =>
    renderToString(
      createElement(FileArrival, {
        sample,
        heading: "سلمى أحمد",
        seal: (draw: boolean) => createElement("i", { "data-draw": String(draw) }),
      }),
    );

  it("العنوان سطرٌ كامل بلا عنصر لكلّ حرف", () => {
    const html = render(false);
    expect(html).toMatch(/<h1[^>]*class="mo-arrive[^"]*"[^>]*>سلمى أحمد<\/h1>/);
    expect(html).not.toMatch(/<span[^>]*>[؀-ۿ]<\/span>/);
  });

  it("الختم لا يُرسم على نموذج", () => {
    expect(render(true)).toContain('data-draw="false"');
    expect(render(false)).toContain('data-draw="true"');
  });

  it("الحركة كلّها تحت no-preference: تقليل الحركة يرى الحالة الأخيرة", () => {
    const css = readFileSync("src/styles/motion.css", "utf8");
    const at = css.indexOf("وصول ملف الكفالة");
    const block = css.slice(at);
    expect(block).toContain("prefers-reduced-motion: no-preference");
    expect(css.slice(0, block.indexOf("prefers-reduced-motion") + at)).not.toContain(".mo-arrive");
  });
});
