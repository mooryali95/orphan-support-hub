import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  CLAIM_TITLE,
  JOURNEY_CHILDREN,
  MIN_FONT_PX,
  MIN_TAP,
  platformMode,
  signedEvent,
  // @ts-expect-error سكربت .mjs بلا أنواع
} from "../../scripts/e2e-sponsor-journey.mjs";
import { signFakePayload } from "@/lib/payments/providers/fake";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("sponsor journey on real code (E1)", () => {
  it("runs in the roles job on the test-only fake provider, never a live key", () => {
    const ci = read(".github/workflows/ci.yml");
    const step = ci.slice(ci.indexOf("رحلة الكافل على الشيفرة الحقيقية"));
    expect(step).toContain("npm run test:e2e:journey");
    expect(step).toContain("PAYMENTS_ENV: test");
    expect(step).toContain('PAYMENTS_FAKE: "1"');
    expect(step.slice(0, step.indexOf("- name:", 10))).not.toMatch(/CREEM|secrets\./);
    expect(read("package.json")).toContain(
      '"test:e2e:journey": "node scripts/e2e-sponsor-journey.mjs"',
    );
  });

  it("walks the real pages at 390x844 in both languages with the agreed limits", () => {
    const s = read("scripts/e2e-sponsor-journey.mjs");
    for (const needle of [
      '["ar", "en"]',
      "width: 390, height: 844",
      "[data-home-ready]",
      "/orphans",
      "[data-more-options]",
      "[data-guest-child-monthly]",
      "/api/payments/webhook/fake/test",
      "[data-guest-claim]",
      "assertLocalTarget",
    ])
      expect(s).toContain(needle);
    expect(s).not.toMatch(/goto\([^)]*\/try/);
    expect(MIN_TAP).toBe(44);
    expect(MIN_FONT_PX).toBe(13);
    expect(new Set(JOURNEY_CHILDREN.map((c: { id: string }) => c.id)).size).toBe(3);
  });

  it("signs webhook events exactly as the fake provider verifies them", () => {
    const key = "unit-test-secret-0000";
    const { raw, signature } = signedEvent({ id: "evt_1", kind: "payment.succeeded" }, key);
    expect(signature).toBe(signFakePayload(raw, key));
  });

  it("reads the platform mode and matches the thanks page claim titles", () => {
    expect(platformMode('export const PLATFORM_MODE: PlatformMode = "trial";')).toBe("trial");
    expect(platformMode(read("src/config/platform.ts"))).toMatch(/^(trial|live)$/);
    const thanks = read("src/routes/support_.thanks.tsx");
    for (const m of thanks.matchAll(/(?:monthlyClaimTitle|claimTitle): "([^"]+)"/g))
      expect(m[1]).toMatch(CLAIM_TITLE);
  });

  it("keeps the fixes the journey found: 44px targets and no 390px overflow", () => {
    expect(read("src/components/orphans/VerificationBadge.tsx")).toContain(
      "inline-flex min-h-11 cursor-pointer",
    );
    const child = read("src/routes/orphans.$orphanId.tsx");
    expect(child).toContain("h-auto min-h-12 w-full py-2 whitespace-normal");
    expect(child).toContain(
      '<label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">',
    );
    expect(read("src/components/payments/PayRoutePanel.tsx")).toContain("min-h-11 min-w-11");
    expect(read("src/components/map/MapSearch.tsx")).toContain("min-h-11 min-w-11");
    expect(read("src/components/orphan/TrustSignals.tsx")).not.toContain(
      "text-muted-foreground/60",
    );
  });
});
