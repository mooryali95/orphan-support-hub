import { describe, expect, it } from "vitest";

import type { EvidenceMonth } from "@/lib/impact-evidence";
import { pulseOf, pulseTone } from "@/lib/month-pulse";

const row = (over: Partial<EvidenceMonth>): EvidenceMonth => ({
  id: `${over.sponsorshipId ?? "a"}-${over.month ?? "2026-12"}`,
  month: "2026-12",
  child: "مريم",
  amount: 50,
  currency: "EUR",
  reached: 0,
  upcoming: false,
  sponsorshipId: "a",
  ...over,
});

describe("pulseOf", () => {
  it("says delivered only when the record has the delivery", () => {
    const p = pulseOf([row({ reached: 3, deliveredAt: "2026-12-11" })], "a");
    expect(p).toMatchObject({ state: "delivered", month: "2026-12", at: "2026-12-11" });
  });

  it("speaks about the newest recorded month, not an empty newer one", () => {
    const rows = [row({ month: "2026-11", reached: 3 }), row({ month: "2026-12", reached: 0 })];
    expect(pulseOf(rows, "a")).toMatchObject({ state: "delivered", month: "2026-11" });
  });

  it("never reads an untold transfer as sent or delivered", () => {
    expect(pulseOf([row({ reached: 3, told: false })], "a")).toMatchObject({
      state: "paid",
      told: false,
    });
  });

  it("puts a refund before a failure, and a failure before progress", () => {
    expect(pulseOf([row({ reached: 1, issue: true, refunded: true })], "a").state).toBe("refunded");
    expect(pulseOf([row({ reached: 1, issue: true })], "a").state).toBe("issue");
  });

  it("is starting before any month is recorded, and ignores upcoming months", () => {
    expect(pulseOf([], "a").state).toBe("starting");
    expect(pulseOf([row({ upcoming: true, reached: 0 })], "a").state).toBe("starting");
  });
});

describe("pulseTone", () => {
  const of = (...states: Array<ReturnType<typeof pulseOf>["state"]>) =>
    states.map((state, i) => ({ sponsorshipId: String(i), state, told: true }));

  it("is delivered only when every sponsorship arrived", () => {
    expect(pulseTone(of("delivered", "delivered"))).toBe("delivered");
    expect(pulseTone(of("delivered", "sent"))).toBe("moving");
  });

  it("lets one problem outrank the rest", () => {
    expect(pulseTone(of("delivered", "issue"))).toBe("issue");
  });

  it("stays quiet with nothing recorded", () => {
    expect(pulseTone([])).toBe("quiet");
    expect(pulseTone(of("starting", "refunded"))).toBe("quiet");
  });
});
