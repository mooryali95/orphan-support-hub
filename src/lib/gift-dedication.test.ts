import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  DEDICATION_LINES,
  dedicationLine,
  GIFT_RELATIONS,
  giftRelation,
  parseDedications,
  relationOf,
} from "./gift-dedication";

const S = "a9200000-0000-4000-8000-000000000001";
const P = "a9200000-0000-4000-8000-000000000002";

describe("«هذا العطاء عن والدتي»: صلةٌ بلا اسم", () => {
  it("says one line per relation, to the giver, in both languages", () => {
    expect(GIFT_RELATIONS.map((r) => dedicationLine(r, "ar"))).toEqual([
      "هذا العطاء عن والدتك",
      "هذا العطاء عن والدك",
      "هذا العطاء عن شخص عزيز عليك",
    ]);
    expect(GIFT_RELATIONS.map((r) => dedicationLine(r, "en"))).toEqual([
      "Given on behalf of your mother",
      "Given on behalf of your father",
      "Given on behalf of someone dear to you",
    ]);
  });

  it("says nothing for «from me», and never repeats a typed name", () => {
    for (const v of [null, undefined, "", "me", "والدتي فاطمة", "Mother", "<b>x</b>", 1, {}]) {
      expect(giftRelation(v)).toBeNull();
      expect(dedicationLine(v, "ar")).toBeNull();
      expect(dedicationLine(v, "en")).toBeNull();
    }
    // no line takes a parameter, so no name can be placed in one
    for (const copy of [DEDICATION_LINES.ar, DEDICATION_LINES.en])
      expect(Object.values(copy).every((l) => typeof l === "string")).toBe(true);
  });

  it("writes Arabic people read without dashes", () => {
    for (const line of Object.values(DEDICATION_LINES.ar)) expect(line).not.toMatch(/[-–—]/);
  });

  it("reads the caller's gifts and drops what it does not know", () => {
    const all = parseDedications({
      sponsorships: [{ id: S, relation: "mother" }, { id: P, relation: "أمّي" }, null],
      pledges: [{ id: P, relation: "dear" }, { relation: "father" }],
    });
    expect(all).toEqual({
      sponsorships: [{ id: S, relation: "mother" }],
      pledges: [{ id: P, relation: "dear" }],
    });
    expect(relationOf(all, "sponsorship", S)).toBe("mother");
    expect(relationOf(all, "pledge", S)).toBeNull();
    expect(relationOf(undefined, "pledge", P)).toBeNull();
    expect(parseDedications(null)).toEqual({ sponsorships: [], pledges: [] });
    expect(parseDedications({ pledges: "x" })).toEqual({ sponsorships: [], pledges: [] });
  });

  it("matches the relations the database accepts", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20261230110000_gift_dedications.sql"),
      "utf8",
    );
    const listed = [
      ...sql.matchAll(/relation (?:TEXT NOT NULL CHECK \(relation )?(?:NOT )?IN \(([^)]+)\)/g),
    ];
    // the column's own check, and both writers
    expect(listed).toHaveLength(3);
    for (const m of listed)
      expect(m[1]!.split(",").map((s) => s.trim().replace(/'/g, ""))).toEqual([...GIFT_RELATIONS]);
  });
});
