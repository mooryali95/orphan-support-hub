import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_PREFIX_EN, officeDisplay } from "@/lib/office-display";
import type { PublicOffice } from "@/lib/organizations.functions";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const ARABIC = /[؀-ۿ]/;

const office = (over: Partial<PublicOffice> = {}): PublicOffice => ({
  id: "1",
  country: "TD",
  country_name: "تشاد",
  name: "[تجريبي] مكتب الندوة في تشاد",
  city: "أنجمينا",
  category: "multi_program",
  demo: true,
  active: false,
  source_url: null,
  source_seen_at: null,
  ...over,
});

describe("office display (/organizations en)", () => {
  it("shows no Arabic for a demo office in English and keeps the sample prefix", () => {
    const d = officeDisplay(office(), "en");
    expect(d.name.startsWith(DEMO_PREFIX_EN)).toBe(true);
    expect(d.name).toContain("Chad");
    expect(d.country).toBe("Chad");
    expect(ARABIC.test(`${d.name}${d.country}${d.city ?? ""}`)).toBe(false);
  });

  it("uses the English city from presence and drops an untranslatable Arabic city", () => {
    expect(officeDisplay(office({ country: "SA", city: "الرياض" }), "en").city).toBe("Riyadh");
    expect(officeDisplay(office({ city: "مدينة مجهولة" }), "en").city).toBeNull();
  });

  it("keeps the record unchanged in Arabic", () => {
    const o = office();
    expect(officeDisplay(o, "ar")).toEqual({ name: o.name, country: o.country_name, city: o.city });
  });
});

describe("route polish", () => {
  it("office filter chips scroll in one row", () => {
    const src = read("src/components/offices/OfficesMap.tsx");
    expect(src).toContain("overflow-x-auto");
    expect(src).not.toMatch(/flex flex-wrap gap-2" role="group"/);
  });

  it("support renders the offering note outside the orphan branch", () => {
    const src = read("src/routes/support.tsx");
    expect(src.match(/<OfferingNote/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("hall inline links keep a 24px hit area on desktop", () => {
    expect(read("src/components/hall/hall.css")).toMatch(
      /\.hall \.linkish,\n\.hall \.sub a \{[^}]*min-height: 24px/,
    );
  });

  it("safeguarding states a response time and a fallback channel", () => {
    const src = read("src/routes/safeguarding.tsx");
    expect(src).toContain("safeguarding-response");
    expect(src).toContain("safeguarding-fallback");
    expect(src).toContain('to="/organizations"');
  });
});
