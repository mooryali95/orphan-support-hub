import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("guest first: browsing and giving never wait for a sign in", () => {
  it("the trial's real door keeps its confirmation and opens the real children list", () => {
    const src = read("../components/try/TryHeader.tsx");
    expect(src).toContain("data-try-real-confirm");
    const go = src.slice(src.indexOf("data-try-real-go"), src.indexOf("data-try-real-sign-in"));
    expect(go).toContain('<Link to="/orphans" onClick={exitDemo}>');
    expect(go).not.toContain("register()");
    // signing in stays an explicit, secondary choice
    expect(src).toMatch(/data-try-real-sign-in[\s\S]*register\(\)/);
  });

  it("leaving the trial invites browsing, not a sign in", () => {
    const src = read("../components/try/TryShell.tsx");
    expect(src).not.toContain('to: "/auth"');
    expect(src).toContain('router.navigate({ to: "/orphans" })');
    // the hint never promises a sign in method the sheet may not show
    expect(src).not.toMatch(/dialogHint:[^\n]*\n[^\n]*(جوجل|Google)/);
  });

  it("a guest on a child page sees the guest monthly payment first, sign in second", () => {
    const src = read("./orphans.$orphanId.tsx");
    expect(src.indexOf("<GuestChildMonthly")).toBeLessThan(src.indexOf("data-sponsor-sign-in"));
    expect(src).toContain('variant={cadence === "monthly" ? "outline" : "default"}');
    expect(read("../components/support/GuestChildMonthly.tsx")).not.toContain('variant="outline"');
  });

  it("supporting a place from the map links to the guest sheet for everyone", () => {
    const src = read("../components/map/MapActions.tsx");
    expect(src).not.toContain("AuthDialog");
  });

  it("the sign in sheet scrolls inside itself so every option stays above the keyboard", () => {
    const src = read("../components/auth/AuthDialog.tsx");
    expect(src).toContain("overflow-y-auto");
    expect(src).toContain("max-h-[calc(100dvh-2rem)]");
    expect(src).toContain("max-sm:top-4");
  });
});

describe("home and FAQ", () => {
  it("home shows up to two real ready children in real mode only, with honest empty and failed states", () => {
    const src = read("./index.tsx");
    expect(src).toMatch(/!isTrial\(\) && \([\s\S]*data-home-ready[\s\S]*limit=\{2\}/);
    expect(src).toContain("readyEmpty");
    expect(src).toContain("readyFailed");
  });

  it("the FAQ answers guest, currency and money path questions in both languages", () => {
    const src = read("./legal.faq.tsx");
    for (const t of [
      "هل أحتاج حساباً لأكفل؟",
      "بأي عملة أدفع؟",
      "كيف يصل المال إلى الطفل؟",
      "Do I need an account to sponsor?",
      "Which currency do I pay in?",
      "How does the money reach the child?",
    ])
      expect(src).toContain(t);
    expect(src).not.toContain("لماذا الدفع الإلكتروني موقوف الآن؟");
    expect(read("./how-it-works.tsx")).toContain('to="/legal/faq"');
  });
});
