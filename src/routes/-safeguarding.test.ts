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

describe("safeguarding form", () => {
  it("cannot be sent by the browser before the page is alive, and says it is getting ready", () => {
    const src = read("src/routes/safeguarding.tsx");
    const form = src.slice(src.indexOf("<form"), src.indexOf("</form>"));
    expect(src).toContain("const ready = useHydrated();");
    expect(form).toContain("<fieldset disabled={!ready}");
    expect(form.indexOf("<fieldset")).toBeLessThan(form.indexOf("<Textarea"));
    expect(form.indexOf("</fieldset>")).toBeGreaterThan(form.indexOf('type="submit"'));
    expect(src.match(/loading: "/g)).toHaveLength(2);
  });
});

describe("safeguarding links", () => {
  it("footer and FAQ link to the page", () => {
    expect(read("src/components/SiteFooter.tsx")).toContain('to="/safeguarding"');
    expect(read("src/routes/legal.faq.tsx").match(/to="\/safeguarding"/g)).toHaveLength(2);
  });
});

describe("safeguarding storage", () => {
  const sql = read("supabase/migrations/20261207100400_safeguarding_reports.sql");
  const now = read("supabase/migrations/20261230120000_protection_and_notices.sql");
  it("table is closed to the public and read by safeguarding officers only", () => {
    expect(sql).toMatch(
      /REVOKE ALL ON public\.safeguarding_reports FROM PUBLIC, anon, authenticated/,
    );
    expect(now).toContain('DROP POLICY IF EXISTS "safeguarding_reports_admin_read"');
    expect(now).toMatch(
      /ON public\.safeguarding_reports\s+FOR SELECT TO authenticated USING \(\(select public\.cc_is_safeguarding_officer\(\)\)\)/,
    );
    for (const s of [sql, now])
      expect(s).not.toMatch(
        /GRANT (INSERT|UPDATE|DELETE)[^;]*safeguarding_reports TO (anon|authenticated)/,
      );
  });
  it("is reachable only through the submit function, which opens an officers' ticket", () => {
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.submit_safeguarding_report\(text, text, text, text\) TO anon, authenticated/,
    );
    const body = now.slice(now.indexOf("FUNCTION public.submit_safeguarding_report"));
    expect(body).toMatch(/SECURITY DEFINER SET search_path = public, pg_temp/);
    expect(body.slice(0, body.indexOf("$fn$;"))).toContain("public.safeguarding_report_ticket(");
  });
});

describe("who reads a report", () => {
  const page = read("src/routes/safeguarding.tsx");
  const faq = read("src/routes/legal.faq.tsx");
  it("the page and the FAQ name the officers, never the admin team, as readers", () => {
    for (const src of [page, faq]) {
      expect(src).not.toMatch(/لا يقرأ البلاغ إلا فريق الإدارة|سيراجعه فريق الإدارة/);
      expect(src).not.toMatch(/admin team (reads|will review)|reports go to the admin team/i);
      expect(src).toContain("لا يقرأ البلاغ إلا مسؤولو حماية الطفل");
      expect(src).toMatch(/only child protection officers read reports/i);
    }
  });
  it("says what happens when no officer is active, and that a signed in reporter is seen", () => {
    expect(page).toContain("أُخبرت الإدارة أنّ بلاغاً ينتظر، ولا يظهر لها نصّه");
    expect(page).toContain("the admin team is told that a report is waiting, without its text");
    expect(page).toContain("ظهر حسابك لمسؤول الحماية");
    expect(page).toContain("If you are signed in, the officer sees your account");
  });
});
