import { describe, expect, it } from "vitest";

import { safeHint, toTransferRows } from "./claim-transfer-log";

describe("claim transfer log", () => {
  it("keeps only named fields and never a child or plaintext email", () => {
    const [row] = toTransferRows([
      {
        id: "a",
        created_at: "2026-12-01T00:00:00Z",
        receipt_no: "R-1",
        amount: "25.00",
        currency: "USD",
        kind: "child_monthly",
        payer_hint: "work@example.test",
        account_hint: "h•••@example.test",
        orphan_id: "child",
        email: "work@example.test",
      },
    ]);
    expect(Object.keys(row!).sort()).toEqual(
      [
        "account_hint",
        "amount",
        "created_at",
        "currency",
        "id",
        "kind",
        "payer_hint",
        "receipt_no",
      ].sort(),
    );
    expect(row!.amount).toBe(25);
    expect(row!.kind).toBe("child_monthly");
    expect(row!.payer_hint).toBe("w•••@example.test");
    expect(JSON.stringify(row)).not.toContain("work@");
  });

  it("treats unknown kinds as one off and masks odd hints", () => {
    expect(toTransferRows([{ id: "b", kind: "general" }])[0]!.kind).toBe("one_off");
    expect(safeHint("nope")).toBe("•••");
    expect(safeHint(null)).toBe("");
    expect(toTransferRows(null)).toEqual([]);
  });
});
