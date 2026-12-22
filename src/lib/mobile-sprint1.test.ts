import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { supportEmail } from "@/config/brand";
import { OFFERING_COPY } from "@/config/offering";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Sprint 1 (M2 to M7, docs/product/backlog.ar.md): mobile journey with no dead end.
// M1 is a trial file and is locked in components/try/real-door.test.ts.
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
    const map = read("components/map/WorldMap.tsx");
    expect(map).toContain('matchMedia?.("(max-width: 639px)")');
    // the open list carries every tappable country (supportable places too), never an empty panel
    expect(map).toContain("listCountries.map((c) => ({");
    expect(map).not.toContain("activeCountries.map((c) => ({\n                        key: c.c");
    expect(map).toContain("data-map-list-empty");
    // the switch has its own row on phones and tablets: neither the list's heading nor the path
    // and search are ever under it, however long the country's name is
    expect(map).toContain(`topControl && "max-lg:top-18"`);
    // and up to xl beside the notice that the figures failed, which reaches the top centre there
    expect(map).toContain(`topControl && (noFigures ? "max-xl:pt-18!" : "max-lg:pt-18!")`);
    expect(map).toContain("absolute inset-y-3 end-3 z-30");
    expect(read("routes/support.tsx")).toMatch(/listFirstOnPhone\s+topControl/);
    // a place chosen on the map or by search closes the list where it would cover the card, and
    // nowhere else: measured on both sides in scripts/e2e-real-pages.mjs
    expect(map).toMatch(
      /if \(selection\.country && \(wrapRef\.current\?\.clientWidth \?\? 0\) < LIST_BESIDE_CARD\)\s+setListOpen\(false\);\s+\}, \[selection\.country, selection\.region\]\)/,
    );
  });

  it("M4: the audited targets are at least 44px", () => {
    expect(read("components/auth/AuthPanel.tsx")).toContain("h-11 min-h-11 flex-1");
    expect(read("routes/auth.tsx")).toContain("inline-flex min-h-11 items-center px-1");
    expect(read("routes/auth.tsx")).toContain(
      'className="flex min-h-11 items-center justify-center lg:hidden"',
    );
    expect(read("components/support/MapHallSwitch.tsx")).toContain(
      "inline-flex min-h-11 items-center",
    );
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
    // no published email: the FAQ is the way out, on a failed and on a closed form alike
    expect(contact).toContain('to="/legal/faq"');
    expect(contact.match(/\{fallback\}/g)?.length).toBe(2);
    expect(supportEmail("")).toBeNull();
    expect(supportEmail(" help@example.org ")).toBe("help@example.org");
  });

  it("M7: no undated promise of general donations", () => {
    expect(OFFERING_COPY.ar.later).not.toContain("لاحق");
    expect(OFFERING_COPY.en.later).not.toMatch(/later/i);
  });
});
