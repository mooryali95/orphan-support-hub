import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SameAddress } from "@/components/admin/contact-center/SameAddress";
import { LocaleProvider } from "@/lib/locale";

const draw = (same: string[] | undefined, locale: "ar" | "en", open?: () => void) =>
  renderToStaticMarkup(
    createElement(LocaleProvider, {
      locale,
      children: createElement(SameAddress, {
        contact: same ? { same_address: same } : {},
        ...(open ? { onOpen: open } : {}),
      }),
    }),
  );

describe("same address in two contact rows", () => {
  it("marks the row in both languages and says nothing when there is one row", () => {
    expect(draw(["b"], "ar")).toContain("جهةٌ أخرى بالعنوان نفسه");
    expect(draw(["b"], "en")).toContain("Another contact has this address");
    expect(draw([], "ar")).toBe("");
    // قاعدةٌ لم يصلها الحقل بعد.
    expect(draw(undefined, "ar")).toBe("");
  });

  it("opens the other row from the card and never says they were merged", () => {
    const html = draw(["b"], "en", () => undefined);
    expect(html).toContain("Open the other contact");
    expect(html).toContain("not merged");
  });

  it("a card opened for another contact starts empty, so a revealed email never shows on it", () => {
    const src = readFileSync("src/components/admin/contact-center/ContactCenter.tsx", "utf8");
    expect(src).toMatch(/<ContactPanel key=\{open\}/);
  });
});
