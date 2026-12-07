import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { supportEmail } from "@/config/brand";
import { OFFERING_COPY } from "@/config/offering";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Sprint 1 (M2 to M7, docs/product/backlog.ar.md): mobile journey with no dead end.
describe("mobile journey sprint 1", () => {
  it("M2: a failed country read says so with a retry, and no empty description is announced", () => {
    const map = read("components/map/WorldMap.tsx");
    expect(map).toContain("data-map-list-failed");
    expect(map).toContain("تعذّر تحميل الدول. أعد المحاولة.");
    expect(map).toContain("countryOnly: (name: string) => `${name}. اضغط Enter للدخول`");
    expect(read("routes/support.tsx")).toContain("onRetry={retryCountries}");
  });

  it("M3: phones open the country list first on /support", () => {
    expect(read("routes/support.tsx")).toContain("listFirstOnPhone");
    expect(read("components/map/WorldMap.tsx")).toContain('matchMedia?.("(max-width: 639px)")');
  });

  it("M4: the audited targets are at least 44px", () => {
    expect(read("components/auth/AuthPanel.tsx")).toContain("h-11 min-h-11 flex-1");
    expect(read("routes/auth.tsx")).toContain("inline-flex min-h-11 items-center px-1");
    expect(read("components/SiteFooter.tsx")).toContain("min-h-11 min-w-11");
    expect(read("routes/legal.faq.tsx")).toContain('<Link to="/safeguarding" className="py-3">');
  });

  it("M5: a visitor who is not signed in sees «الدخول», not «لوحتي»", () => {
    const f = read("components/SiteFooter.tsx");
    expect(f).toContain('signIn: "الدخول"');
    expect(f).toMatch(
      /user \? \(\s*<FooterLink to="\/dashboard">[\s\S]*?: \(\s*<FooterLink to="\/auth">/,
    );
  });

  it("M6: thanks without a token points to /contact, and /contact can retry", () => {
    expect(read("routes/support_.thanks.tsx")).toContain("لم يصلك البريد؟ تواصل معنا");
    const contact = read("routes/contact.lazy.tsx");
    expect(contact).toContain("setAttempt((n) => n + 1)");
    expect(contact).toContain("supportEmail()");
    expect(supportEmail("")).toBeNull();
    expect(supportEmail(" help@example.org ")).toBe("help@example.org");
  });

  it("M7: no undated promise of general donations", () => {
    expect(OFFERING_COPY.ar.later).not.toContain("لاحق");
    expect(OFFERING_COPY.en.later).not.toMatch(/later/i);
  });
});
