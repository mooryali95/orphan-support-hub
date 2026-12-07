import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  DELIVERY_OVERDUE_DAYS,
  deliveryErrorOf,
  isDeliveryProofPath,
  overdueCount,
} from "@/lib/admin-deliveries";

const O = "f7c00000-0000-4000-8000-000000000001";
const D = "f7d00000-0000-4000-8000-000000000001";

describe("deliveryErrorOf", () => {
  it("maps database refusals to codes the panel explains", () => {
    expect(deliveryErrorOf("delivery_denied")).toBe("delivery_denied");
    expect(deliveryErrorOf("proof_missing")).toBe("proof_missing");
    expect(deliveryErrorOf("proof_outside_orphan")).toBe("proof_outside_orphan");
    expect(deliveryErrorOf("proof_required")).toBe("proof_required");
    expect(deliveryErrorOf("mfa_required")).toBe("mfa_required");
  });
  it("never shows a raw message for anything else", () => {
    expect(deliveryErrorOf("connection reset")).toBe("failed");
    expect(deliveryErrorOf(null)).toBe("failed");
  });
});

describe("isDeliveryProofPath", () => {
  it("accepts only this disbursement's proof inside the child's own folder", () => {
    expect(isDeliveryProofPath(O, D, `${O}/other-1700-delivery-${D}-receipt.jpg`)).toBe(true);
    expect(isDeliveryProofPath(O, D, `${O}/id-1700-passport.jpg`)).toBe(false);
    expect(isDeliveryProofPath(O, D, `other/other-1700-delivery-${D}-r.jpg`)).toBe(false);
    expect(isDeliveryProofPath(O, D, `${O}/x/other-1700-delivery-${D}-r.jpg`)).toBe(false);
  });
});

describe("admin delivery panel wiring", () => {
  const route = readFileSync("src/routes/_authenticated/admin.tsx", "utf8");
  const fns = readFileSync("src/lib/admin-deliveries.functions.ts", "utf8");
  it("loads the panel lazily in the transfers tab", () => {
    expect(route).toMatch(/lazy\(\(\) => import\("@\/components\/admin\/PendingDeliveries"\)\)/);
    expect(route).not.toMatch(/^import .*PendingDeliveries/m);
  });
  it("checks is_admin and aal2 before calling the database", () => {
    expect(fns.indexOf('rpc("is_admin")')).toBeGreaterThan(-1);
    expect(fns.indexOf("sessionIsStrong(context.claims)")).toBeLessThan(
      fns.indexOf('"confirm_disbursement_delivery"'),
    );
  });
});

describe("overdue deliveries (O2) and owner summary (O1)", () => {
  const sql = readFileSync(
    "supabase/migrations/20261228112000_overdue_deliveries_owner_summary.sql",
    "utf8",
  );
  const route = readFileSync("src/routes/_authenticated/admin.tsx", "utf8");
  const fns = readFileSync("src/lib/admin-deliveries.functions.ts", "utf8");
  it("mirrors the SQL threshold", () => {
    expect(sql).toMatch(
      new RegExp(`delivery_overdue_days\\(\\)[\\s\\S]*?SELECT ${DELIVERY_OVERDUE_DAYS} `),
    );
  });
  it("counts only overdue rows", () => {
    expect(overdueCount([{ overdue: true }, { overdue: false }, { overdue: true }])).toBe(2);
  });
  it("alerts through notify(), never a new notifications writer", () => {
    expect(sql).toMatch(/PERFORM public\.notify\(/);
    expect(sql).not.toMatch(/INSERT INTO public\.notifications/);
  });
  it("loads the owner summary lazily and checks is_admin and aal2 first", () => {
    expect(route).toMatch(/lazy\(\(\) => import\("@\/components\/admin\/OwnerWeeklySummary"\)\)/);
    expect(route).not.toMatch(/^import .*OwnerWeeklySummary/m);
    const at = fns.indexOf("getOwnerWeeklySummary");
    expect(fns.indexOf("sessionIsStrong(context.claims)", at)).toBeLessThan(
      fns.indexOf('"admin_weekly_summary"'),
    );
  });
});
