import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

import { OfficesAdmin } from "@/components/offices/OfficesAdmin";

const office = (id: string, name: string) => ({
  id,
  name,
  country: "LK",
  region: null,
  city: "كولومبو",
  category: "health",
  active: true,
  is_demo: false,
  members: [],
});
const overview = {
  countries: [{ code: "LK", name: "سريلانكا", status: "active" }],
  roles: [{ key: "field_officer", label: "ميداني" }],
  offices: [office("1", "مكتب كولومبو"), office("2", "مكتب كاندي")],
  donor_entities: [
    { id: "e1", name: "مؤسسة الخير", type: "foundation", status: "pending" },
    { id: "e2", name: "مؤسسة البرّ", type: "foundation", status: "pending" },
  ],
};
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { overview }, isPending: false }),
  useQueryClient: () => ({}),
}));
vi.mock("@tanstack/react-start", async (real) => ({
  ...(await real<object>()),
  useServerFn: () => () => Promise.resolve({ ok: true, error: null }),
}));

const words = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** اسم كلّ حقلٍ وزرٍّ كما يقرؤه قارئ الشاشة: من aria-label، أو `label for`، أو ما يلفّه. */
function names(html: string): string[] {
  const labelFor = new Map(
    [...html.matchAll(/<label[^>]*\sfor="([^"]+)"[^>]*>(.*?)<\/label>/gs)].map((m) => [
      m[1],
      words(m[2]!),
    ]),
  );
  const around = [...html.matchAll(/<label[^>]*>(.*?)<\/label>/gs)].map((m) => ({
    from: m.index,
    to: m.index + m[0].length,
    text: words(m[1]!),
  }));
  return [...html.matchAll(/<(input|select|textarea|button)\b([^>]*)>/g)].map((m) => {
    const at = m.index;
    const aria = /aria-label="([^"]+)"/.exec(m[2]!)?.[1];
    const id = /\sid="([^"]+)"/.exec(m[2]!)?.[1];
    if (m[1] === "button") return aria ?? words(html.slice(at, html.indexOf("</button>", at)));
    return (
      aria ?? (id && labelFor.get(id)) ?? around.find((l) => at > l.from && at < l.to)?.text ?? ""
    );
  });
}

const FIELDS = new Set(["input", "select", "textarea", "Input", "Textarea", "SelectTrigger"]);
const HAS_FIELD = new RegExp(`<(${[...FIELDS].join("|")})\\b`);

/** كلّ حقلٍ في الشيفرة بلا اسم: لا aria-label، ولا id يشير إليه وسم، ولا وسمٌ يلفّه. */
export function unnamed(text: string): number[] {
  const file = ts.createSourceFile("x.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: number[] = [];
  const visit = (n: ts.Node) => {
    if (
      (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) &&
      FIELDS.has(n.tagName.getText(file))
    ) {
      const attrs = n.attributes.properties;
      const attr = (name: string) =>
        attrs.find((a) => ts.isJsxAttribute(a) && a.name.getText(file) === name)?.getText(file);
      const type = attr("type") ?? "";
      const named =
        attrs.some((a) => ts.isJsxSpreadAttribute(a)) ||
        attr("aria-label") ||
        attr("aria-labelledby") ||
        attr("id") ||
        attr("title") ||
        /true/.test(attr("aria-hidden") ?? "") ||
        /hidden|submit/.test(type) ||
        / hidden(=|$)/.test(` ${attrs.map((a) => a.getText(file)).join(" ")}`);
      let up: ts.Node | undefined = n.parent;
      let inLabel = false;
      while (up && !inLabel) {
        // وسمٌ أو مكوّن حقلٍ (Field…) يلفّه بوسم
        inLabel =
          ts.isJsxElement(up) &&
          /^label$|Label$|Field$/.test(up.openingElement.tagName.getText(file));
        up = up.parent;
      }
      if (!named && !inLabel)
        out.push(file.getLineAndCharacterOfPosition(n.getStart(file)).line + 1);
    }
    ts.forEachChild(n, visit);
  };
  visit(file);
  return out;
}

describe("لكلّ حقلٍ اسم", () => {
  it("شاشة المكاتب: كلّ حقلٍ وزرٍّ مسمّى، وما في سطر المكتب يسمّي مكتبه", () => {
    const html = renderToStaticMarkup(h(OfficesAdmin));
    expect(names(html).filter((n) => !n)).toEqual([]);
    const rows = html.split("<li").slice(1);
    expect(rows).toHaveLength(4);
    for (const [i, who] of [...overview.offices, ...overview.donor_entities].entries()) {
      const row = names(rows[i]!.split("</li>")[0]!);
      expect(row.length, who.name).toBeGreaterThan(1);
      expect(
        row.filter((n) => !n.includes(who.name)),
        who.name,
      ).toEqual([]);
    }
  });

  it("لا حقل بلا اسمٍ في الشيفرة كلّها", () => {
    const src = join(process.cwd(), "src");
    const bare = (readdirSync(src, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".tsx") && !f.includes(".test."))
      .map((f) => [f, readFileSync(join(src, f), "utf8")] as const)
      .filter(([, text]) => HAS_FIELD.test(text))
      .flatMap(([f, text]) => unnamed(text).map((line) => `${f}:${line}`));
    expect(bare).toEqual([]);
  }, 60_000);
});
