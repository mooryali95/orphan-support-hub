import { createServer } from "node:net";
import { describe, expect, it } from "vitest";

// @ts-expect-error plain ESM script without types
import { freePort, healthy, unstyledReason } from "../../scripts/e2e-server.mjs";
// @ts-expect-error plain ESM script without types
import { ROLE_MATRIX, trialRoleVisits } from "../../scripts/e2e-pages.mjs";

describe("late stylesheet guard", () => {
  it("fails a page with no sheets, empty rules or the browser default font", () => {
    expect(unstyledReason({ sheets: 0, rules: 0, font: "Tajawal" })).toBeTruthy();
    expect(unstyledReason({ sheets: 1, rules: 0, font: "Tajawal" })).toBeTruthy();
    expect(unstyledReason({ sheets: 1, rules: 40, font: '"Times New Roman"' })).toBeTruthy();
    expect(unstyledReason({ sheets: 1, rules: 40, font: "IBM Plex Sans Arabic" })).toBeNull();
  });
});

describe("test server", () => {
  it("skips a taken port instead of exiting", async () => {
    const taken = createServer();
    const port: number = await new Promise((r) =>
      taken.listen(0, "127.0.0.1", () => r((taken.address() as { port: number }).port)),
    );
    try {
      const got = await freePort(port);
      expect(got).not.toBe(port);
    } finally {
      taken.close();
    }
  });

  it("treats a 5xx or a refused connection as unhealthy", async () => {
    expect(await healthy("http://x", async () => ({ status: 503 }))).toBe(false);
    expect(await healthy("http://x", async () => ({ status: 200 }))).toBe(true);
    expect(
      await healthy("http://x", async () => {
        throw new Error("ECONNREFUSED");
      }),
    ).toBe(false);
  });
});

describe("role screenshot matrix", () => {
  it("covers all five roles with /try equivalents", () => {
    expect(ROLE_MATRIX.map((r: { key: string }) => r.key)).toEqual([
      "supporter",
      "country_supervisor",
      "data_entry",
      "viewer",
      "admin",
    ]);
    for (const r of ROLE_MATRIX) expect(r.trial).toMatch(/^\/try\//);
  });

  it("uses /try only when no Supabase key is present", () => {
    expect(trialRoleVisits({})).toHaveLength(5);
    expect(trialRoleVisits({ E2E_ROLES: "1", SUPABASE_PUBLISHABLE_KEY: "k" })).toEqual([]);
    expect(trialRoleVisits({ E2E_TRIAL: "0" })).toEqual([]);
  });
});
