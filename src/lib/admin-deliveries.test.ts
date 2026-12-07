import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { deliveryErrorOf, isDeliveryProofPath } from "@/lib/admin-deliveries";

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
