import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { CLAIM_LINK_VALID_DAYS } from "./claim-validity";

const sql = readFileSync(
  join(process.cwd(), "supabase/migrations/20261211100000_guest_supports.sql"),
  "utf8",
);

describe("CLAIM_LINK_VALID_DAYS", () => {
  it("matches the server's claim token expiry from payment", () => {
    const fromPaid = [...sql.matchAll(/paid_at \+ interval '(\d+) days'/g)].map((m) =>
      Number(m[1]),
    );
    expect(fromPaid.length).toBeGreaterThanOrEqual(2);
    for (const days of fromPaid) expect(days).toBe(CLAIM_LINK_VALID_DAYS);
  });
});
