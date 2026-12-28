import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("guest first: browsing and giving never wait for a sign in", () => {
  it("a guest on a child page sees the guest monthly payment first, sign in second", () => {
    const src = read("./orphans.$orphanId.tsx");
    expect(src.indexOf("<GuestChildMonthly")).toBeLessThan(src.indexOf("data-sponsor-sign-in"));
    // وحين لا يسع الطفل ضيفاً فالدخول هو الطريق، لا زرٌّ ثانوي.
    expect(src).toContain('const guestMonthly = !user && cadence === "monthly"');
    expect(src).toContain('variant={guestMonthly ? "outline" : "default"}');
    expect(read("../components/support/GuestChildMonthly.tsx")).not.toContain('variant="outline"');
  });

  it("a guest who wrote a message or asked to stay anonymous is told it is not sent, before paying", () => {
    expect(read("./orphans.$orphanId.tsx")).toContain(
      'unsent={message.trim() !== "" || anonymous}',
    );
    const src = read("../components/support/GuestChildMonthly.tsx");
    expect(src.indexOf("data-guest-unsent")).toBeGreaterThan(0);
    expect(src.indexOf("data-guest-unsent")).toBeLessThan(src.indexOf("{t.start}"));
  });

  it("«on whose behalf» is one choice for the guest, the account and the sign in between them", () => {
    const src = read("./orphans.$orphanId.tsx");
    expect(src.match(/<DedicationSlot/g)).toHaveLength(1);
    // the guest's own payment carries it, both ways to sign in keep it, and the account sends it
    expect(src).toContain("dedication={dedication}");
    const drafts = [...src.matchAll(/saveDraft\(\{([^}]*)\}\)/g)].map((m) => m[1]);
    expect(drafts).toHaveLength(2);
    for (const d of drafts) expect(d).toMatch(/\bdedication,/);
    expect(src).toContain("setDedication(draft.dedication)");
    expect(src).toContain("...(dedication ? { dedication } : {})");
    expect(read("../components/support/GuestChildMonthly.tsx")).toContain(
      "...(dedication ? { dedication } : {})",
    );
    // below the amount, above what pays; and never in the address bar
    expect(src.indexOf("<DedicationSlot")).toBeGreaterThan(src.indexOf('id="amount"'));
    expect(src.indexOf("<DedicationSlot")).toBeLessThan(src.indexOf("<GuestChildMonthly"));
  });

  it("supporting a place from the map links to the guest sheet for everyone", () => {
    const src = read("../components/map/MapActions.tsx");
    expect(src).not.toContain("AuthDialog");
  });

  it("the sign in sheet scrolls inside itself so every option stays above the keyboard", () => {
    const src = read("../components/auth/AuthSheet.tsx");
    expect(src).toContain("overflow-y-auto");
    expect(src).toContain("max-h-[calc(100dvh-2rem)]");
    expect(src).toContain("max-sm:top-4");
  });
});

describe("home and FAQ", () => {
  // the delivery document holds a guardian's signature: no donor screen opens it
  it("no public page promises the donor a look at the delivery document", () => {
    for (const p of [
      "./index.tsx",
      "../components/brand/TrustLine.tsx",
      "../components/home/SampleJourneyPreview.tsx",
    ]) {
      expect(read(p)).not.toMatch(/بمستندٍ تراه|document you can see/);
      expect(read(p)).toContain("بمستندٍ تحفظه الإدارة");
    }
  });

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
