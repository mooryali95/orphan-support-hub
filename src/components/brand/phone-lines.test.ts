import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OwnerLetterhead } from "@/components/brand/OwnerMoments";
import { brandFor } from "@/config/brand";

/** كلّ مكوّنٍ في المصدر نصّاً: ما يُكسر سطره على الهاتف يُفحص في صنفه، لا في لقطة. */
const SOURCES = import.meta.glob<string>("/src/**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("ما يُقرأ على هاتفٍ عرضه 390", () => {
  it("زرٌّ يقبل سطرين يطول معهما: ارتفاعه الثابت يقصّ السطر الثاني", () => {
    const cut = Object.entries(SOURCES).flatMap(([file, text]) =>
      [...text.matchAll(/<Button\b[^>]*?className="([^"]*)"/g)]
        .map((m) => m[1] ?? "")
        .filter((c) => /\bwhitespace-normal\b/.test(c) && !/\bh-auto\b/.test(c))
        .map((c) => `${file}: ${c}`),
    );
    expect(Object.keys(SOURCES).length).toBeGreaterThan(100);
    expect(cut).toEqual([]);
  });

  it("رقم الإيصال في صفحة الشكر كلمةٌ واحدة لا تنكسر عند شرطتها", () => {
    for (const locale of ["ar", "en"] as const) {
      const no = "G-202612-A16E51CB";
      const html = renderToString(
        createElement(OwnerLetterhead, {
          trust: brandFor(locale).ownerTrustLine(no),
          children: null,
        }),
      );
      expect(html).toContain(`<bdi dir="ltr" class="whitespace-nowrap">${no}</bdi>`);
    }
  });
});
