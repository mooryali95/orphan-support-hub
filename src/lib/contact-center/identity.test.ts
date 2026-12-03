import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  CONTACT_KINDS,
  LIFECYCLES,
  LINK_TYPES,
  MERGE_STATES,
  emailHash,
  normalizeEmail,
} from "@/lib/contact-center/identity";

const SQL = readFileSync("supabase/migrations/20261223101000_contact_center_identity.sql", "utf8");

function checkList(column: string): string[] {
  const m = SQL.match(new RegExp(`${column}[^\\n]*?IN \\(([^)]*)\\)`));
  if (!m) throw new Error(`no CHECK for ${column}`);
  return [...m[1]!.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]!);
}

describe("contact center identity", () => {
  it("normalises like cc_email_hash", () => {
    expect(normalizeEmail("  Payer@Example.TEST ")).toBe("payer@example.test");
    expect(normalizeEmail("not-an-email")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
  });

  it("hashes the normalised email with sha256 hex", async () => {
    const want = createHash("sha256").update("payer@example.test").digest("hex");
    expect(await emailHash(" Payer@Example.test")).toBe(want);
    expect(await emailHash("x")).toBeNull();
  });

  it("keeps the constants in step with the migration's CHECK lists", () => {
    expect(checkList("kind  ")).toEqual([...CONTACT_KINDS]);
    expect(checkList("CHECK \\(lifecycle")).toEqual([...LIFECYCLES]);
    expect(checkList("type        TEXT NOT NULL CHECK \\(type")).toEqual([...LINK_TYPES]);
    expect(checkList("state         TEXT")).toEqual([...MERGE_STATES]);
  });

  it("stores no plaintext email column in cc_ tables", () => {
    expect(SQL).not.toMatch(/\n\s+(payer_)?email\s+TEXT/);
  });
});
