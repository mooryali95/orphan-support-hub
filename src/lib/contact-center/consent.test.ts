import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PURPOSES, SUPPRESSION_REASONS, blockedBySuppression, isGranted } from "./consent";

const sql = readFileSync("supabase/migrations/20261223102000_contact_center_consent.sql", "utf8");

describe("contact center consent", () => {
  it("mirrors cc_purposes rows", () => {
    for (const p of PURPOSES) {
      const row = new RegExp(`\\('${p.key}',\\s*${p.legalMandatory},\\s*'${p.basis}'`);
      expect(sql).toMatch(row);
    }
    expect(PURPOSES.filter((p) => p.legalMandatory).map((p) => p.key)).toEqual(["transactional"]);
  });

  it("mirrors suppression reasons", () => {
    const list = SUPPRESSION_REASONS.map((r) => `'${r}'`).join(",");
    expect(sql).toContain(`reason IN (${list})`);
  });

  it("never assumes consent", () => {
    expect(isGranted("fundraising", null)).toBe(false);
    expect(isGranted("impact", null)).toBe(true);
    expect(isGranted("impact", "withdraw")).toBe(false);
    expect(isGranted("transactional", "withdraw")).toBe(true);
  });

  it("broader suppression wins, transactional still goes", () => {
    expect(blockedBySuppression("transactional", ["all"])).toBe(false);
    expect(blockedBySuppression("service", ["all"])).toBe(true);
    expect(blockedBySuppression("service", ["marketing"])).toBe(false);
    expect(blockedBySuppression("fundraising", ["marketing"])).toBe(true);
  });
});
