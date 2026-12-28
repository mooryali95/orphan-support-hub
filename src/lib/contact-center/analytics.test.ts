import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  RETENTION_DAYS,
  analyticsError,
  clampDays,
  exportFileName,
  hideSmall,
  reasonOk,
  retentionPct,
  rollupStalled,
} from "./analytics";

const sql = readFileSync(
  "supabase/migrations/20261226103000_contact_center_analytics_rights.sql",
  "utf8",
);

describe("hideSmall mirrors cc_cell", () => {
  it("hides 1 to 4 for country teams only", () => {
    expect([0, 1, 4, 5].map((n) => hideSmall(n, false))).toEqual([0, null, null, 5]);
    expect(hideSmall(3, true)).toBe(3);
  });
});

describe("periods and cohorts", () => {
  it("clamps days to 7..365", () => {
    expect([1, 30, 999, Number.NaN].map(clampDays)).toEqual([7, 30, 365, 30]);
  });
  it("gives no percentage for a hidden or pending cell", () => {
    expect(retentionPct(10, 7)).toBe(70);
    expect(retentionPct(null, 3)).toBeNull();
    expect(retentionPct(10, null)).toBeNull();
    expect(retentionPct(0, 0)).toBeNull();
    expect(retentionPct(10, "pending")).toBeNull();
  });
});

describe("retention policy", () => {
  it("matches the frozen cc_retention_policy rows", () => {
    for (const [key, days] of Object.entries(RETENTION_DAYS)) {
      expect(sql).toMatch(new RegExp(`\\('${key}', ${days},`));
    }
  });
});

describe("daily rollup", () => {
  it("says it has stopped when the hourly run left it behind", () => {
    const now = Date.parse("2026-12-28T12:00:00Z");
    expect(rollupStalled("2026-12-28T11:10:00Z", now)).toBe(false);
    expect(rollupStalled("2026-12-28T05:00:00Z", now)).toBe(true);
    expect(rollupStalled(null, now)).toBe(false);
  });
});

describe("data subject requests", () => {
  it("needs a written reason of 10 to 500 characters", () => {
    expect(reasonOk("قصير")).toBe(false);
    expect(reasonOk("طلب صاحب البيانات بالبريد")).toBe(true);
    expect(reasonOk("x".repeat(501))).toBe(false);
  });
  it("names the export by request id only", () => {
    expect(exportFileName("1b2c3d4e-0000-4000-8000-000000000001")).toBe(
      "kahatayn-dsr-1b2c3d4e-0000-4000-8000-000000000001.json",
    );
    expect(exportFileName("../a@b.c")).toBe("kahatayn-dsr-abc.json");
  });
  it("maps unknown errors to failed", () => {
    expect(analyticsError("staff_account")).toBe("staff_account");
    expect(analyticsError("boom")).toBe("failed");
  });
  it("keeps the export free of child data and internal notes", () => {
    const fn = sql.slice(
      sql.indexOf("FUNCTION public.cc_dsr_export"),
      sql.indexOf("cc_notes_guard"),
    );
    expect(fn).not.toMatch(/'orphan_id'|display_name|photo|FROM public\.cc_notes/);
    expect(fn).toMatch(/mask_email/);
  });
});
