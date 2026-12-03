import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// @ts-expect-error سكربت .mjs بلا أنواع
import { totp } from "../../scripts/role-accounts.mjs";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("contact center browser walk", () => {
  it("computes RFC 6238 TOTP codes", () => {
    // RFC 6238 vector: secret "12345678901234567890" (base32 below), SHA1, T=59s → 94287082 → 287082
    expect(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59_000)).toBe("287082");
    expect(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1_111_111_109_000)).toBe("081804");
  });

  it("runs in the roles job and enables TOTP only on the runner copy", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toContain("node scripts/e2e-contact-center.mjs");
    expect(ci).toMatch(/\[auth\.mfa\.totp\][^\n]*enroll_enabled = true/);
    expect(read("supabase/config.toml")).not.toContain("mfa");
  });

  it("walks both languages, both widths, the public form and both admin tabs", () => {
    const s = read("scripts/e2e-contact-center.mjs");
    for (const needle of [
      '"ar", "en"',
      "width: 360",
      "width: 1280",
      "/contact",
      '"contacts", "golive"',
    ])
      expect(s).toContain(needle);
  });

  it("settles every contact center panel and exercises filters and the safeguarding view", () => {
    const s = read("scripts/e2e-contact-center.mjs");
    for (const sel of [
      "[data-ticket-queue]",
      "[data-ticket-filters]",
      "[data-saved-replies]",
      "[data-segment-builder]",
      "[data-campaign-templates]",
      "[data-campaigns]",
      "[data-journeys]",
      "[data-comms-analytics]",
    ])
      expect(s).toContain(sel);
    expect(s).toContain("exerciseQueue");
    expect(s).toMatch(/Safeguarding/);
    expect(s).toContain('[data-panel-state="loading"][role=status]');
  });

  it("fails only getLaunchReadiness and expects its own failure state", () => {
    const s = read("scripts/e2e-contact-center.mjs");
    const marker = /READINESS_MARKER = "([a-z_]+)"/.exec(s)?.[1];
    expect(marker).toBeTruthy();
    // the marker must be a launch-readiness row key, so only that call is failed
    expect(read("src/lib/launch-readiness.ts")).toContain(`${marker}:`);
    expect(s).toContain('[data-launch-readiness] [data-panel-state="error"]');
    // no blanket failure of every server function
    expect(s).not.toMatch(/_serverFn\/\*\*", \(r\) => r\.fulfill\(\{ status: 500/);
  });
});
