/**
 * رفض الخادم بلغة الزائر: كلّ سببٍ برمزٍ ثابت وجملةٍ بالعربية والإنجليزية، والنصّ العربي يبقى
 * بجانب الرمز كما كان، فلا يتعطّل تبويبٌ فُتح قبل النشر.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";

import { setMessages } from "./locale";
import { refusalText } from "./refusal-text";
import { refuse, sentenceOf, type RefusalCode } from "./start-refusals";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const SERVER = [
  "./guest-checkout.functions.ts",
  "./support.functions.ts",
  "./payments.functions.ts",
  "./sponsorships.functions.ts",
  "./fx-snapshot.server.ts",
];
/** the codes the server names, read from its own calls */
const CODES = [
  ...new Set(
    SERVER.flatMap((p) => [
      ...[...read(p).matchAll(/refuse\(\s*(?:ended \? )?"([a-z_]+)"(?: : "([a-z_]+)")?/g)].flatMap(
        (m) => [m[1]!, m[2]].filter((c): c is string => Boolean(c)),
      ),
      ...[...read(p).matchAll(/^\s*\["[a-z_]+", "([a-z_]+)"\]/gm)].map((m) => m[1]!),
    ]),
  ),
] as RefusalCode[];
const ARGS = ["12.50", "USD", "2026-12-01"];

afterEach(() => setMessages("sq", {}));

describe("رموز الرفض", () => {
  it("كلّ رمزٍ له جملةٌ بالعربية وأخرى بالإنجليزية، بلا شرطات ولا موضعٍ فارغ", () => {
    expect(CODES.length).toBeGreaterThan(35);
    for (const code of CODES) {
      const ar = refuse(code, ...ARGS).error;
      const en = sentenceOf(code, ARGS, "en");
      expect(ar, code).toMatch(/[؀-ۿ]/);
      expect(en, code).toMatch(/[a-z]/);
      expect(en, code).not.toMatch(/[؀-ۿ]/);
      for (const text of [ar, en]) expect(text, code).not.toMatch(/[—–]|undefined/);
    }
  });

  it("الخادم لا يكتب نصّ رفضٍ بلا رمزه", () => {
    // `sponsorships.functions.ts` also manages a running sponsorship: only its creation is here
    for (const p of SERVER.filter((x) => !x.includes("sponsorships"))) {
      const plain = [...read(p).matchAll(/ok: false[^}]*?error: ["`][^"`]*[؀-ۿ]/g)];
      expect(
        plain.map((m) => m[0]),
        p,
      ).toEqual([]);
    }
  });
});

describe("refusalText", () => {
  it("بالعربية نصّ الخادم نفسه، وبغيرها جملة الرمز بمواضعها", async () => {
    const res = refuse("file_currency", "GBP", "EUR");
    expect(res).toMatchObject({ code: "file_currency", args: ["GBP", "EUR"] });
    expect(await refusalText(res, "ar")).toBe(res.error);
    expect(await refusalText(res, "en")).toBe(
      "Paying in GBP is not available for this file right now. Choose the file's currency (EUR).",
    );
  });

  it("سبب التعليق الذي كتبته الإدارة بالعربية، ولغيرها جملةٌ عامّة", async () => {
    const held = { ...refuse("collection_held"), error: "صيانةٌ مجدولة حتى الأحد." };
    expect(await refusalText(held, "ar")).toBe("صيانةٌ مجدولة حتى الأحد.");
    expect(await refusalText(held, "en")).toBe("Online collection is paused for now.");
  });

  it("لغةٌ ثالثة تأخذ ترجمتها المنشورة، وإلا الإنجليزية", async () => {
    const res = refuse("currency_refused", "XOF");
    expect(await refusalText(res, "sq")).toContain("does not take XOF yet");
    setMessages("sq", { "lib/start-refusals.currency_refused": "Pagesa nuk pranon {0}." });
    expect(await refusalText(res, "sq")).toBe("Pagesa nuk pranon XOF.");
  });

  it("خادمٌ أقدم بلا رمز يبقى نصّه، ورمزٌ لا يُعرف يترك الجملة للورقة", async () => {
    expect(await refusalText({ error: "نصٌّ قديم" }, "en")).toBe("نصٌّ قديم");
    expect(await refusalText({ error: "نصٌّ جديد", code: "not_known_here" }, "en")).toBeNull();
    expect(await refusalText({ error: "نصٌّ جديد", code: "toString" }, "en")).toBeNull();
  });
});
