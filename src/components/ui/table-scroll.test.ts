import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { TableScroll } from "@/components/ui/table-scroll";

// جدولٌ أعرض من الهاتف في صندوقٍ يُخفي ما زاد لا تُبلَغ أعمدته الأخيرة، وفي صندوقٍ يُمرَّر بلا دورٍ
// ولا تركيز لا يبلغها إلا من يلمس الشاشة. فكلّ جدولٍ في TableScroll، إلا المسمّاة هنا بسببها.
const SRC = join(process.cwd(), "src");
const ALLOWED: Record<string, string> = {
  "components/admin/transfers/BankList.tsx": "كشفٌ يُطبع، والصفحة ورقة",
  "components/admin/overview/panels.tsx": "ثلاثة أعمدةٍ من عددٍ ومبلغ، وعناوينها تلتفّ",
  "components/vision/Trend.tsx": "بديل رسمٍ لقارئ الشاشة وحده",
  "routes/legal.privacy.tsx": "عمودان من كلامٍ يلتفّ",
};

/** كلّ `<table>` ليس ابنَ TableScroll مباشرةً: السطر، وما فوقه. */
export function bareTables(text: string): string[] {
  const file = ts.createSourceFile("x.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const nameOf = (n: ts.Node) =>
    ts.isJsxElement(n)
      ? n.openingElement.tagName.getText(file)
      : ts.isJsxSelfClosingElement(n)
        ? n.tagName.getText(file)
        : "";
  const visit = (n: ts.Node) => {
    if (nameOf(n) === "table") {
      let up = n.parent;
      while (up && !ts.isJsxElement(up)) up = up.parent;
      if (!up || nameOf(up) !== "TableScroll")
        out.push(
          `${file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1} في <${up ? nameOf(up) : "؟"}>`,
        );
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return out;
}

const files = (readdirSync(SRC, { recursive: true }) as string[])
  // قوالب البريد صفحاتٌ ثابتة العرض، لا شاشات
  .filter(
    (f) => f.endsWith(".tsx") && !f.includes(".test.") && !f.startsWith("lib/email-templates"),
  )
  .map((f) => ({ path: relative(SRC, join(SRC, f)), text: readFileSync(join(SRC, f), "utf8") }))
  .filter((f) => f.text.includes("<table"));

describe("كلّ جدولٍ يُبلَغ كلّه", () => {
  it("كلّ جدولٍ في TableScroll، والباقي مسمّى بسببه", () => {
    expect(files.length).toBeGreaterThan(15);
    const bare = files
      .filter((f) => !(f.path in ALLOWED))
      .flatMap((f) => bareTables(f.text).map((x) => `${f.path}:${x}`));
    expect(bare).toEqual([]);
  }, 60_000);

  it("لا اسم باقياً في القائمة لملفٍّ لم يعد يحتاجه", () => {
    const needed = files.filter((f) => bareTables(f.text).length > 0).map((f) => f.path);
    expect(Object.keys(ALLOWED).filter((p) => !needed.includes(p))).toEqual([]);
  });

  it("الفحص يمسك صندوقاً يُمرَّر أو يُخفي، ويقبل TableScroll", () => {
    expect(bareTables('<div className="overflow-hidden"><table></table></div>')).toHaveLength(1);
    expect(bareTables('<div className="overflow-auto"><table {...p} /></div>')).toHaveLength(1);
    expect(bareTables('<TableScroll label="x"><table></table></TableScroll>')).toEqual([]);
  });

  it("TableScroll منطقةٌ لها اسمٌ يبلغها المفتاح Tab، وتركيزها ظاهر", () => {
    const html = renderToStaticMarkup(h(TableScroll, { label: "المكاتب", className: "mt-4" }));
    for (const part of [
      'role="region"',
      'aria-label="المكاتب"',
      'tabindex="0"',
      "overflow-x-auto",
      "focus-visible:outline-2",
      "mt-4",
    ])
      expect(html).toContain(part);
  });
});
