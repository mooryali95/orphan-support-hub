import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { childStartRefusal } from "@/lib/payments.functions";
import { refuse } from "@/lib/start-refusals";
import { childSupportRefusal } from "./support-open";

const db = (answers: Record<string, unknown>) => ({
  rpc: async (fn: string) =>
    fn in answers
      ? { data: answers[fn], error: null }
      : { data: null, error: { message: "permission denied" } },
});

describe("childSupportRefusal", () => {
  it("lets a child through only where the money can be sent on", async () => {
    expect(await childSupportRefusal(db({ transfer_support_open: true }), "o")).toBeNull();
    expect(
      await childSupportRefusal(
        db({ transfer_support_open: false, golden_accepts_new_support: true }),
        "o",
      ),
    ).toEqual(refuse("country_not_ready"));
  });

  it("gives a held file the same neutral text as any closed file", async () => {
    expect(
      await childSupportRefusal(
        db({ transfer_support_open: false, golden_accepts_new_support: false }),
        "o",
      ),
    ).toEqual(refuse("child_under_verification"));
  });

  it("fails closed when the database does not answer", async () => {
    const failed = refuse("start_failed");
    expect(await childSupportRefusal(db({}), "o")).toEqual(failed);
    expect(await childSupportRefusal(db({ transfer_support_open: null }), "o")).toEqual(failed);
    expect(await childSupportRefusal(db({ transfer_support_open: false }), "o")).toEqual(failed);
  });

  it("is asked before a route is chosen, so a manual transfer is refused as well", () => {
    const src = readFileSync("src/lib/payments.functions.ts", "utf8");
    const start = src.slice(src.indexOf("export const startCheckout"));
    expect(start.indexOf("childSupportRefusal(supabaseAdmin")).toBeGreaterThan(0);
    expect(start.indexOf("childSupportRefusal(supabaseAdmin")).toBeLessThan(
      start.indexOf("pickCheckoutRoute"),
    );
    const guest = src.slice(src.indexOf("export const startGuestChildCheckout"));
    // the guest's gate is inside create_guest_child_support, before any provider session
    expect(guest.indexOf("create_guest_child_support")).toBeGreaterThan(0);
    expect(guest.indexOf("create_guest_child_support")).toBeLessThan(
      guest.indexOf("createCheckout"),
    );
    expect(childStartRefusal("country_not_ready")).toEqual(refuse("country_not_ready"));
  });

  it("stops a closed country before a pending sponsorship is written", () => {
    const src = readFileSync("src/lib/sponsorships.functions.ts", "utf8");
    const create = src.slice(src.indexOf("export const createSponsorship"));
    const gate = create.indexOf('refuse("country_not_ready")');
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(create.indexOf(".insert("));
  });
});
