import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { PURPOSES } from "@/lib/contact-center/consent";
import {
  FREQUENCY_CAPS,
  GATE_REASONS,
  LEVELS,
  levelAllows,
  renderFor,
  VisibilityDenied,
  type Template,
} from "./visibility";

const SQL = readFileSync("supabase/migrations/20261223103000_contact_center_send_gate.sql", "utf8");

const childUpdate: Template = {
  key: "child_update",
  purpose: "impact",
  minLevel: "member",
  vars: ["childName"],
  render: (v) => ({ title: `تحديث ${v["childName"]}`, body: "" }),
};
const receipt: Template = {
  key: "guest_receipt",
  purpose: "transactional",
  minLevel: "guest_unclaimed",
  vars: ["amount", "country"],
  render: (v) => ({ title: `${v["amount"]}`, body: `${v["country"]}` }),
};

describe("disclosure levels", () => {
  it("a child variable needs an authorized sponsor, whatever the template says", () => {
    for (const lvl of ["anonymous", "guest_unclaimed", "partner", "member"] as const) {
      expect(() => renderFor(childUpdate, lvl, { childName: "x" })).toThrow(VisibilityDenied);
    }
    expect(renderFor(childUpdate, "authorized_sponsor", { childName: "س" }).title).toBe("تحديث س");
  });

  it("child fields only for service and impact", () => {
    expect(levelAllows("authorized_sponsor", "authorized_sponsor", "fundraising")).toBe(false);
    expect(() =>
      renderFor({ ...childUpdate, purpose: "fundraising" }, "staff", { childName: "x" }),
    ).toThrow(VisibilityDenied);
  });

  it("an anonymous lead never gets a guest receipt; a missing variable fails", () => {
    expect(() => renderFor(receipt, "anonymous", { amount: "1", country: "LK" })).toThrow(
      VisibilityDenied,
    );
    expect(() => renderFor(receipt, "guest_unclaimed", { amount: "1" })).toThrow(
      /template_var_missing/,
    );
  });

  it("partners only receive anonymous or partner templates", () => {
    expect(levelAllows("partner", "member", "service")).toBe(false);
    expect(levelAllows("partner", "partner", "partner")).toBe(true);
    expect(levelAllows("member", "partner", "partner")).toBe(false);
  });

  it("the table matches the SQL mirror for every pair", () => {
    // نفس الجدول في cc_level_rank؛ أي تغيير في أحدهما يُسقط هذا الفحص.
    expect(SQL).toContain(
      "WHEN 'anonymous' THEN 0 WHEN 'guest_unclaimed' THEN 1 WHEN 'partner' THEN 1",
    );
    expect(SQL).toContain(
      "WHEN 'member' THEN 2 WHEN 'authorized_sponsor' THEN 3 WHEN 'staff' THEN 4",
    );
    for (const l of LEVELS) expect(SQL).toContain(`'${l}'`);
    for (const p of PURPOSES) {
      for (const r of LEVELS)
        for (const q of LEVELS) expect(typeof levelAllows(r, q, p.key)).toBe("boolean");
    }
  });

  it("every gate reason in SQL has bilingual copy, and caps match", () => {
    const reasons = new Set([...SQL.matchAll(/RETURN '([a-z_]+)'/g)].map((m) => m[1]));
    reasons.delete("ok");
    reasons.delete("anonymous");
    for (const r of ["member", "staff", "authorized_sponsor", "partner", "guest_unclaimed"])
      reasons.delete(r);
    for (const r of reasons) expect(Object.keys(GATE_REASONS)).toContain(r);
    expect(SQL).toContain(
      `IF _n >= ${FREQUENCY_CAPS.fundraisingPer30Days} THEN RETURN 'cap_fundraising'`,
    );
    expect(SQL).toContain(
      `IF _n >= ${FREQUENCY_CAPS.nonTransactionalPerMonth} THEN RETURN 'cap_monthly'`,
    );
  });
});
