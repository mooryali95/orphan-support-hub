import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import raw from "@/config/brand.json";
import { BRAND, safeguardingOfficer } from "@/config/brand";
import { reportErrorOf, reportRef } from "@/lib/safeguarding-report.functions";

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
  it("is reachable only from our server, which counts each sender apart, and opens an officers' ticket", () => {
    expect(now).toContain(
      "DROP FUNCTION public.submit_safeguarding_report(text, text, text, text);",
    );
    const body = now.slice(now.indexOf("CREATE FUNCTION public.submit_safeguarding_report"));
    expect(body).toMatch(/SECURITY DEFINER SET search_path = public/);
    expect(body.slice(0, body.indexOf("$fn$;"))).toContain("public.safeguarding_report_ticket(");
    expect(now).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.submit_safeguarding_report\([^)]*\) TO service_role;/,
    );
    expect(now).not.toMatch(
      /GRANT EXECUTE ON FUNCTION public\.submit_safeguarding_report[^;]*TO [^;]*(anon|authenticated)/,
    );
    const page = read("src/routes/safeguarding.tsx");
    expect(page).toContain("useServerFn(sendSafeguardingReport)");
    expect(page).not.toContain("@/integrations/supabase/client");
    const fn = read("src/lib/safeguarding-report.functions.ts");
    // الحساب من الجلسة المتحقَّق منها، ونصّ البلاغ لا يصل إلى سجلّ الخادم.
    expect(fn).toContain("supabaseAdmin.auth.getClaims(token)");
    expect(fn).toContain('logServerError("safeguarding.report", r.error);');
  });
  it("gives the reporter the number the officer sees, and names each refusal", () => {
    expect(reportRef("0a1b2c3d-0000-4000-8000-000000000000")).toBe("H-0A1B2C3D");
    expect(now).toContain("'H-' || upper(left(");
    expect(reportErrorOf("rate_limited")).toBe("rate_limited");
    expect(reportErrorOf("concern_length")).toBe("concern_length");
    expect(reportErrorOf("boom")).toBe("failed");
  });
  it("after sending says what happens next and that the field organisation is not told", () => {
    const page = read("src/routes/safeguarding.tsx");
    expect(page).toContain("لا تُخبر المنصّة الجهةَ الميدانية بأنّك أبلغت");
    expect(page).toContain("does not tell the field organisation that you reported");
    // ومن رُدّ أو تعذّر إرساله يقرأ أين يذهب إن كان الطفل في خطر.
    expect(page.match(/فاتّصل بالشرطة في بلدك/g)).toHaveLength(2);
    expect(page.match(/call the police in your country/g)).toHaveLength(2);
  });
});

describe("who reads a report", () => {
  const page = read("src/routes/safeguarding.tsx");
  const faq = read("src/routes/legal.faq.tsx");
  it("the page and the FAQ name the officers, never the admin team, as readers", () => {
    for (const src of [page, faq]) {
      expect(src).not.toMatch(/لا يقرأ البلاغ إلا فريق الإدارة|سيراجعه فريق الإدارة/);
      expect(src).not.toMatch(/admin team (reads|will review)|reports go to the admin team/i);
      expect(src).toContain("لا يقرأ البلاغ إلا مسؤولو الحماية");
      expect(src).toMatch(/only safeguarding officers read reports/i);
    }
  });
  it("says what happens when no officer is active, and that a signed in reporter is seen", () => {
    expect(page).toContain("أُخبرت الإدارة أنّ بلاغاً ينتظر، ولا يظهر لها نصّه");
    expect(page).toContain("the admin team is told that a report is waiting, without its text");
    expect(page).toContain("ظهر حسابك لمسؤول الحماية");
    expect(page).toContain("If you are signed in, the officer sees your account");
  });
});
