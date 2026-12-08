import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { ATHARI_ANCHORS, ATHARI_VIEWBOX } from "@/data/athari-anchors";
import { WAMY_PRESENCE } from "@/data/wamy-presence";
import type { ConstellationStar } from "@/lib/impact-constellation";
import {
  buildLens,
  defaultView,
  initialView,
  normCode,
  orbitPositions,
  parseView,
  starCodes,
} from "@/lib/impact-lens";
import type { SponsorshipLedger } from "@/lib/ledger.functions";

const star = (id: string, over: Partial<ConstellationStar> = {}): ConstellationStar => ({
  id,
  kind: "sponsorship",
  at: "2026-01-05",
  month: "2026-01",
  country: null,
  countryCode: null,
  childName: null,
  target: null,
  months: [],
  runs: [],
  glow: 0.4,
  halo: false,
  href: null,
  lastProven: null,
  ...over,
});

describe("buildLens: every place from the record's own country code", () => {
  it("follows the code, never the name it carries", () => {
    // Egypt's name with Albania's code: the lens follows the code
    const lens = buildLens({
      stars: [star("s-1", { country: "مصر" })],
      codes: { "s-1": { country: "al" } },
      focus: null,
    });
    expect(lens.stars[0]!.countryCode).toBe("AL");
    expect(lens.countries.map((c) => c.code)).toEqual(["AL"]);
  });

  it("drops a row whose target is in another country (the «Tirana» incident)", () => {
    const lens = buildLens({
      stars: [
        star("k-1", { kind: "in_kind", country: "تيرانا" }),
        star("s-2"),
        star("q-3", { kind: "qualification" }),
      ],
      codes: {
        "k-1": { country: "AL", target: "EG" },
        "s-2": { country: "EG", target: "AL" },
        "q-3": { country: "EG", target: "EG" },
      },
      focus: null,
    });
    expect(lens.incoherent).toBe(2);
    expect(lens.stars.map((s) => s.id)).toEqual(["q-3"]);
    expect(lens.countries.map((c) => c.code)).toEqual(["EG"]);
  });

  it("never guesses a code from a name; such rows stay in «أنت» as unplaced", () => {
    const lens = buildLens({
      stars: [star("s-1", { country: "Egypt" })],
      codes: {},
      focus: null,
    });
    expect(lens.stars[0]!.countryCode).toBeNull();
    expect(lens.countries).toEqual([]);
    expect(lens.unplaced).toBe(1);
  });

  it("one dot per code however many supports, counts per kind and no amount", () => {
    const lens = buildLens({
      stars: [
        star("s-1"),
        star("s-2", { at: "2026-03-01", month: "2026-03", lastProven: "2026-05" }),
        star("k-3", { kind: "in_kind", halo: true }),
      ],
      codes: { "s-1": { country: "SN" }, "s-2": { country: "SN" }, "k-3": { country: "SN" } },
      focus: null,
    });
    expect(lens.countries).toHaveLength(1);
    const c = lens.countries[0]!;
    expect(c.counts).toEqual({ sponsorship: 2, in_kind: 1 });
    expect(c.kinds).toEqual(["sponsorship", "in_kind"]);
    expect(c.lastMonth).toBe("2026-05");
    expect(c.halo).toBe(true);
    expect(JSON.stringify(lens)).not.toMatch(/amount|currency|photo/);
  });

  it("live mode draws only focus countries; older rows elsewhere stay out of «الدول»", () => {
    const lens = buildLens({
      stars: [star("s-1"), star("s-2")],
      codes: { "s-1": { country: "PK" }, "s-2": { country: "AL" } },
      focus: ["LK", "PK", "TH", "SD", "SN"],
    });
    expect(lens.countries.map((c) => c.code)).toEqual(["PK"]);
    expect(lens.outsideFocus).toBe(1);
    expect(lens.stars).toHaveLength(2);
  });
});

describe("starCodes", () => {
  it("reads explicit code fields only", () => {
    const ledger = {
      sponsorship: { id: "a" },
      orphan: { country: "Egypt", country_code: "eg" },
      months: [],
    } as unknown as SponsorshipLedger;
    const named = {
      sponsorship: { id: "b" },
      orphan: { country: "Egypt" },
      months: [],
    } as unknown as SponsorshipLedger;
    const codes = starCodes({ ledgers: [ledger, named], qualification: [], inKind: [] });
    expect(codes["s-a"]).toEqual({ country: "EG", target: "EG" });
    expect(codes["s-b"]).toEqual({ country: null, target: null });
  });
});

describe("views", () => {
  it("defaults to «أنت» for a sponsor and «الدول» otherwise", () => {
    expect(defaultView({ hasSponsorship: true })).toBe("person");
    expect(defaultView({ hasSponsorship: false })).toBe("country");
  });

  it("opens on ?view=, then the stored choice, then the default", () => {
    expect(initialView({ hasSponsorship: true }, "?view=whole", "country")).toBe("whole");
    expect(initialView({ hasSponsorship: true }, "?view=bogus", "country")).toBe("country");
    expect(initialView({ hasSponsorship: true }, "", "nope")).toBe("person");
    expect(parseView("person")).toBe("person");
    expect(normCode(" pk ")).toBe("PK");
    expect(normCode("Pakistan")).toBeNull();
  });

  it("places children on the inner ring and other kinds outside, by time not value", () => {
    const pos = orbitPositions(
      [
        { id: "a", kind: "sponsorship" },
        { id: "b", kind: "sponsorship" },
        { id: "c", kind: "in_kind" },
      ],
      { inner: 80, outer: 150 },
    );
    expect(pos["a"]!.r).toBe(80);
    expect(pos["b"]!.r).toBe(80);
    expect(pos["c"]!.r).toBe(150);
    expect(pos["a"]!.angle).not.toBe(pos["b"]!.angle);
  });
});

describe("athari map", () => {
  it("anchors every WAMY presence code inside the viewBox", () => {
    for (const { code } of WAMY_PRESENCE) {
      const a = ATHARI_ANCHORS[code];
      expect(a, code).toBeDefined();
      expect(a![0]).toBeGreaterThan(0);
      expect(a![0]).toBeLessThan(ATHARI_VIEWBOX.w);
      expect(a![1]).toBeGreaterThan(0);
      expect(a![1]).toBeLessThan(ATHARI_VIEWBOX.h);
    }
  });

  it("keeps the dot file under 15KB gzip, one path in currentColor", () => {
    const svg = readFileSync("public/geo/athari-dots.svg", "utf8");
    expect(gzipSync(svg).length).toBeLessThan(15 * 1024);
    expect(svg.match(/<path /g)).toHaveLength(1);
    expect(svg).toContain('stroke="currentColor"');
  });

  it("the lens chunk carries no map library and no child photo", () => {
    const src = readFileSync("src/components/impact/lens/ImpactLens.tsx", "utf8");
    expect(src).not.toMatch(/d3-geo|topojson|hall-geo|world\.json|three/);
    expect(src).not.toMatch(/photo_url|<img/);
    expect(src).not.toMatch(/try-support|trial-|try\//);
  });
});
