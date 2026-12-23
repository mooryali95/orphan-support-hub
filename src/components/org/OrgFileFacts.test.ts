import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OrgFileFacts } from "@/components/org/OrgFileFacts";
import { LocaleProvider, type Locale } from "@/lib/locale";

const said = (locale: Locale, city: string | null) =>
  renderToStaticMarkup(
    createElement(LocaleProvider, {
      locale,
      children: createElement(OrgFileFacts, {
        file: { code: "LK-0101", city, funded_monthly: 20, monthly_need: 35, currency: "USD" },
      }),
    }),
  )
    .replace(/<[^>]+>/g, "")
    .replace(/[\u2066-\u2069\u200e\u200f\u061c]/g, "")
    .replace(/\u00a0/g, " ");

describe("بطاقة الملفّ عند جهته", () => {
  it("الرقمان مسمَّيان: كم تغطّي الكفالات ومن كم", () => {
    expect(said("ar", "كولومبو")).toMatch(
      /^LK-0101 · كولومبو · الكفالات تغطّي .*20.* من .*35.* شهرياً$/,
    );
    expect(said("en", "Colombo")).toMatch(/Sponsorships cover \$20(\.00)? of \$35(\.00)? a month$/);
  });

  it("مدينةٌ لم تُسجَّل لا تُذكر، ولا يُكتب مكانها أنها غائبة", () => {
    expect(said("ar", null)).toMatch(/^LK-0101 · الكفالات تغطّي/);
    expect(said("ar", " ")).toMatch(/^LK-0101 · الكفالات تغطّي/);
    expect(said("en", null)).not.toMatch(/city/i);
  });
});
