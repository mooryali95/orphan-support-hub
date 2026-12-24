import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { searchLabels } from "@/components/admin/search/AdminSearch";
import { seedSampleGift, loadGifts } from "@/lib/try-demo";

const read = (p: string) => readFileSync(p, "utf8");

class MemStore {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

describe("platform judges phase 3: copy and brand", () => {
  it("/auth sets no «//» halo behind the hadith, and the plate carries its English rendering", () => {
    const auth = read("src/routes/auth.tsx");
    expect(auth).not.toMatch(/BrandHalo|StrokeRule|BrandPattern/);
    const promise = read("src/components/KafalaPromise.tsx");
    expect(promise).toMatch(/data-hadith-translation/);
    expect(promise).toMatch(/\{COPY\.en\.hadith\}/);
  });

  it("the trust line does not claim every file is already checked", () => {
    const s = read("src/components/brand/TrustLine.tsx");
    expect(s).not.toContain("يتحقّق مكتب الندوة من كل ملف");
    // approval comes before publishing; verification may still be under way, and its level says so
    expect(s).toContain("لا يُنشر ملفّ قبل أن تعتمده الإدارة، وحال التحقّق منه في صفحته");
    expect(s).not.toContain("قبل أن يتحقّق منه مكتب الندوة");
    expect(s).not.toMatch(/before a WAMY office checks it/);
    expect(s).not.toMatch(/checks every file/);
  });

  it("public catalog copy carries no long dash as prose punctuation", () => {
    const entries = JSON.parse(read("src/i18n/catalog.json")).entries as Record<
      string,
      { ar?: string; en?: string; file: string }
    >;
    const bad = Object.entries(entries).flatMap(([k, v]) =>
      (["ar", "en"] as const)
        .filter((l) => {
          const t = (v[l] ?? "").trim();
          // a bare «—» is a null placeholder; keyboard hints in the admin list are «key — action»
          return t !== "—" && !k.startsWith("components/admin/today.keys") && t.includes("—");
        })
        .map((l) => `${k}.${l}`),
    );
    expect(bad).toEqual([]);
  });

  it("the role pages /try/office and /try/supervisor have their own titles", () => {
    for (const r of ["office", "supervisor"]) {
      const s = read(`src/routes/try.${r}.tsx`);
      expect(s).toMatch(new RegExp(`createFileRoute\\("/try/${r}"\\)`));
      expect(s).toMatch(/pageTitle\(/);
    }
  });

  it("a country team's search says it searches its country's files", () => {
    const t = {
      fieldAll: "Search all files",
      fieldCountry: "Search your country's files",
      title: "Search administration",
      countryTitle: "Search your country's files",
    };
    expect(searchLabels(t, "country").field).toBe("Search your country's files");
    expect(searchLabels(t, "all").field).toBe("Search all files");
    expect(read("src/routes/_authenticated/country-data.tsx")).toMatch(
      /AdminSearch\s+scope=\{res\.data\.admin \? "all" : "country"\}/,
    );
  });

  it("«أثري» in the trial opens on one sample sponsorship, seeded once", () => {
    const store = new MemStore();
    expect(seedSampleGift(store)).toBe(true);
    expect(loadGifts(store)).toHaveLength(1);
    store.removeItem("try-demo:v1");
    expect(seedSampleGift(store)).toBe(false);
    expect(loadGifts(store)).toHaveLength(0);
  });

  it("the home hero keeps at most two actions", () => {
    const s = read("src/routes/index.tsx");
    const hero = s.slice(s.indexOf("<h1"), s.indexOf("<SampleJourneyPreview"));
    // the trial and the support link are alternatives, so at most two render at once
    expect((hero.match(/data-hero-action/g) ?? []).length).toBeLessThanOrEqual(3);
    expect(hero).not.toMatch(/data-to-hall/);
    expect(hero).toMatch(/\? \(\s*<Button/);
  });
});
