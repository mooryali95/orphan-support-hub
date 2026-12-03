import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  ATTRIBUTES,
  attributesFor,
  checkRules,
  parseScope,
  rulesMinLevel,
  segmentError,
} from "@/lib/contact-center/segments";

const sql = readFileSync("supabase/migrations/20261225101000_contact_center_segments.sql", "utf8");

describe("attribute catalog mirror", () => {
  it("matches every catalog row in the migration and carries no child attribute", () => {
    const rows = [
      ...sql.matchAll(
        /^\s+\('([a-z_]+)', '(text|int|bool)', '\{([a-z,]+)\}', (?:NULL|'\{[a-z_,]+\}'), '([a-z_]+)',\n\s+'\{([a-z,]+)\}'/gm,
      ),
    ];
    expect(rows.map((r) => r[1]).sort()).toEqual(ATTRIBUTES.map((a) => a.key).sort());
    for (const [, key, type, ops, level, purposes] of rows) {
      const a = ATTRIBUTES.find((x) => x.key === key)!;
      expect([a.type, a.ops.join(","), a.minLevel, a.purposes.join(",")]).toEqual([
        type,
        ops,
        level,
        purposes,
      ]);
    }
    expect(ATTRIBUTES.some((a) => /orphan|child/.test(a.key))).toBe(false);
  });
});

describe("checkRules", () => {
  const ok = { match: "all", conditions: [{ attr: "country", op: "eq", value: "LK" }] };
  it("accepts a catalog rule", () => {
    expect(checkRules(ok, "service")).toBeNull();
    expect(
      checkRules(
        { match: "any", conditions: [{ attr: "kind", op: "in", value: ["guest", "member"] }] },
        "impact",
      ),
    ).toBeNull();
  });
  it("refuses attributes outside the catalog or the purpose", () => {
    expect(
      checkRules(
        { match: "all", conditions: [{ attr: "orphan_id", op: "eq", value: "x" }] },
        "service",
      ),
    ).toBe("unknown_attribute");
    expect(
      checkRules(
        { match: "all", conditions: [{ attr: "has_refund", op: "eq", value: true }] },
        "fundraising",
      ),
    ).toBe("attribute_purpose");
    expect(checkRules(ok, "transactional")).toBe("bad_purpose");
  });
  it("refuses bad shapes, operators and values", () => {
    expect(checkRules({ ...ok, sql: "true" }, "service")).toBe("bad_rules");
    expect(checkRules({ match: "all", conditions: [] }, "service")).toBe("bad_rules");
    expect(
      checkRules(
        { match: "all", conditions: [{ attr: "country", op: "gte", value: "LK" }] },
        "service",
      ),
    ).toBe("bad_operator");
    expect(
      checkRules(
        { match: "all", conditions: [{ attr: "country", op: "eq", value: "LK; DROP" }] },
        "service",
      ),
    ).toBe("bad_value");
    expect(
      checkRules(
        { match: "all", conditions: [{ attr: "days_since_gift", op: "gte", value: 1.5 }] },
        "service",
      ),
    ).toBe("bad_value");
  });
});

describe("helpers", () => {
  it("lifts the level to the strictest attribute", () => {
    expect(
      rulesMinLevel({ match: "all", conditions: [{ attr: "country", op: "eq", value: "LK" }] }),
    ).toBe("anonymous");
    expect(
      rulesMinLevel({
        match: "all",
        conditions: [{ attr: "active_sponsorships", op: "gte", value: 1 }],
      }),
    ).toBe("member");
  });
  it("lists attributes per purpose", () => {
    expect(attributesFor("partner").map((a) => a.key)).not.toContain("has_refund");
  });
  it("parses a scope", () => {
    expect(parseScope("")).toBeNull();
    expect(parseScope("lk, PK، lk")).toEqual(["LK", "PK"]);
    expect(parseScope("LKA")).toBe("bad");
  });
  it("maps unknown errors to failed", () => {
    expect(segmentError("unknown_attribute")).toBe("unknown_attribute");
    expect(segmentError("boom")).toBe("failed");
  });
});
