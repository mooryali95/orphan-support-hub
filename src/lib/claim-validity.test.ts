import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { CLAIM_LINK_VALID_DAYS } from "./claim-validity";

const read = (file: string) =>
  readFileSync(join(process.cwd(), "supabase/migrations", file), "utf8");

describe("CLAIM_LINK_VALID_DAYS", () => {
  it("matches the server's claim token expiry", () => {
    const fromPaid = [
      ...read("20261211100000_guest_supports.sql").matchAll(/paid_at \+ interval '(\d+) days'/g),
    ].map((m) => Number(m[1]));
    expect(fromPaid.length).toBeGreaterThanOrEqual(2);
    for (const days of fromPaid) expect(days).toBe(CLAIM_LINK_VALID_DAYS);
  });

  // the message says «30 days» on the day it is sent: a payment whose event waited weeks still gets a living link
  it("counts it from the day the link is sent", () => {
    const truth = read("20261230100000_payment_truth.sql");
    for (const [from, to] of [
      ["guest_receipt_mail_token(uuid,text)", "now()"],
      ["record_guest_payment_base(", "GREATEST(_g.paid_at, now())"],
    ] as const) {
      const patch = truth.slice(truth.indexOf(`('public.${from}`)).slice(0, 900);
      expect(patch).toContain(`$a$_g.paid_at + interval '${CLAIM_LINK_VALID_DAYS} days'$a$`);
      expect(patch).toContain(`$b$${to} + interval '${CLAIM_LINK_VALID_DAYS} days'$b$`);
    }
  });
});
