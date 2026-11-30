import { describe, expect, it } from "vitest";

import { COUNTRY_CODES, countryName } from "@/lib/countries";

describe("country names", () => {
  it("never render CLDR's spaced hyphen", () => {
    for (const lang of ["ar", "en", "sq", "fr", "tr"]) {
      for (const code of COUNTRY_CODES) expect(countryName(code, lang)).not.toContain(" - ");
    }
  });

  it("use the familiar hyphen-free forms", () => {
    expect(countryName("CG", "ar")).toBe("الكونغو برازافيل");
    expect(countryName("TL", "ar")).toBe("تيمور الشرقية");
    expect(countryName("CD", "en")).toBe("DR Congo");
  });
});
