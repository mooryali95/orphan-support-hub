import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import raw from "@/config/brand.json";
import { BRAND, safeguardingOfficer } from "@/config/brand";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("safeguarding officer", () => {
  it("lives in brand.json owner and reaches BRAND", () => {
    expect(raw.owner.safeguardingOfficer).toEqual(
      expect.objectContaining({ name: expect.any(String), contact: expect.any(String) }),
    );
    expect(BRAND.safeguardingOfficer).toBe(raw.owner.safeguardingOfficer);
  });

  it("is pending until both name and contact are given", () => {
    expect(safeguardingOfficer({ name: "", contact: "" })).toBeNull();
    expect(safeguardingOfficer({ name: "  ", contact: "x@example.test" })).toBeNull();
    expect(safeguardingOfficer({ name: "Officer", contact: "" })).toBeNull();
    expect(safeguardingOfficer({ name: " Officer ", contact: " x@example.test " })).toEqual({
      name: "Officer",
      contact: "x@example.test",
    });
  });

  it("the page reads the officer from brand and says pending otherwise", () => {
    const src = read("src/routes/safeguarding.tsx");
    expect(src).toContain("safeguardingOfficer()");
    expect(src).toContain("officerPending");
    expect(src).toContain('"submit_safeguarding_report"');
  });
});

describe("safeguarding links", () => {
  it("footer and FAQ link to the page", () => {
    expect(read("src/components/SiteFooter.tsx")).toContain('to="/safeguarding"');
    expect(read("src/routes/legal.faq.tsx").match(/to="\/safeguarding"/g)).toHaveLength(2);
  });
});

describe("safeguarding storage", () => {
  const sql = read("supabase/migrations/20261207100000_safeguarding_reports.sql");
  it("table is closed to the public and read by admins only", () => {
    expect(sql).toMatch(
      /REVOKE ALL ON public\.safeguarding_reports FROM PUBLIC, anon, authenticated/,
    );
    expect(sql).toMatch(/FOR SELECT TO authenticated USING \(\(select public\.is_admin\(\)\)\)/);
    expect(sql).not.toMatch(
      /GRANT (INSERT|UPDATE|DELETE)[^;]*safeguarding_reports TO (anon|authenticated)/,
    );
  });
  it("is reachable only through the submit function", () => {
    expect(sql).toMatch(/SECURITY DEFINER SET search_path = public, pg_temp/);
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.submit_safeguarding_report\(text, text, text, text\) TO anon, authenticated/,
    );
  });
});
