import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  businessAdd,
  canFlagSafeguarding,
  FLAG_REASON_MAX,
  FLAG_REASON_MIN,
  flagReasonOk,
  isBreached,
  maskText,
  nextDue,
  slaDue,
  slaHours,
  ticketError,
} from "@/lib/contact-center/tickets";

const at = (s: string) => new Date(s);

describe("businessAdd (same cases as contact-center-tickets-verification.sql)", () => {
  it("rolls Thursday afternoon over the weekend to Sunday", () => {
    expect(businessAdd(at("2026-12-03T15:00:00+03:00"), 2).toISOString()).toBe(
      at("2026-12-06T09:00:00+03:00").toISOString(),
    );
  });
  it("skips Friday and Saturday", () => {
    expect(businessAdd(at("2026-12-04T10:00:00+03:00"), 1).toISOString()).toBe(
      at("2026-12-06T09:00:00+03:00").toISOString(),
    );
  });
  it("waits for opening hour and closes at 16:00", () => {
    expect(businessAdd(at("2026-12-06T07:00:00+03:00"), 8).toISOString()).toBe(
      at("2026-12-06T16:00:00+03:00").toISOString(),
    );
    expect(businessAdd(at("2026-12-06T07:00:00+03:00"), 9).toISOString()).toBe(
      at("2026-12-07T09:00:00+03:00").toISOString(),
    );
  });
  it("adds nothing for zero hours", () => {
    const d = at("2026-12-05T23:00:00Z");
    expect(businessAdd(d, 0).getTime()).toBe(d.getTime());
    expect(businessAdd(new Date("x"), 2).getTime()).toBeNaN();
  });
});

describe("slaDue", () => {
  it("uses clock hours for safeguarding and urgent", () => {
    const from = at("2026-12-03T15:00:00+03:00");
    expect(slaDue(from, "safeguarding", "urgent")[0].toISOString()).toBe(
      at("2026-12-03T16:00:00+03:00").toISOString(),
    );
    expect(slaDue(from, "payment", "urgent")[0].getTime() - from.getTime()).toBe(4 * 3600_000);
  });
  it("uses business hours otherwise", () => {
    const [first] = slaDue(at("2026-12-03T08:14:00+03:00"), "payment", "normal");
    expect(first.toISOString()).toBe(at("2026-12-08T08:14:00+03:00").toISOString());
  });
  it("keeps the safeguarding first response at one hour whatever the priority", () => {
    expect(slaHours("safeguarding", "low")).toEqual([1, 24]);
  });
});

describe("maskText", () => {
  it("keeps only the first letter of each word", () => {
    expect(maskText("  كفالة أحمد  Ali ")).toBe("ك••• أ••• A••");
    expect(maskText("سؤال عن كفالة سارة")).toBe("س••• ع• ك••• س•••");
  });
  it("never returns a child name", () => {
    expect(maskText("بلاغ عن الطفلة سارة")).not.toContain("سارة");
  });
  it("returns null for empty", () => {
    expect(maskText("")).toBeNull();
    expect(maskText(null)).toBeNull();
  });
});

describe("helpers", () => {
  it("maps unknown errors to failed", () => {
    expect(ticketError("escalation_required")).toBe("escalation_required");
    expect(ticketError("permission denied for table")).toBe("failed");
  });
  it("picks the next due date", () => {
    const row = { first_responded_at: null, first_response_due: "a", resolve_due: "b" };
    expect(nextDue(row)).toEqual({ kind: "first_response", at: "a" });
    expect(nextDue({ ...row, first_responded_at: "x" })).toEqual({ kind: "resolution", at: "b" });
  });
  it("flags any breach", () => {
    expect(isBreached({ first_response: false, resolution: false, escalation: true })).toBe(true);
    expect(isBreached({ first_response: false, resolution: false, escalation: false })).toBe(false);
  });
});

describe("safeguarding flag", () => {
  it("is one way and never for merged tickets", () => {
    expect(canFlagSafeguarding({ category: "report", merged_into: null })).toBe(true);
    expect(canFlagSafeguarding({ category: "safeguarding", merged_into: null })).toBe(false);
    expect(canFlagSafeguarding({ category: "general", merged_into: "x" })).toBe(false);
  });
  it("needs a written reason within the database bounds", () => {
    expect(flagReasonOk("   short   ")).toBe(false);
    expect(flagReasonOk("mentions harm to a child")).toBe(true);
    expect(flagReasonOk("x".repeat(501))).toBe(false);
  });
  it("matches the migration bounds", () => {
    const sql = readFileSync(
      "supabase/migrations/20261224103000_contact_center_inbox_ui.sql",
      "utf8",
    );
    expect(sql).toContain(`NOT BETWEEN ${FLAG_REASON_MIN} AND ${FLAG_REASON_MAX}`);
    expect(sql).toMatch(/cc_ticket_flag_safeguarding[\s\S]*cc_ticket_scoped\(_id, 'read'\)/);
  });
});

describe("erasure decision on a safeguarding ticket", () => {
  it("knows and explains every refusal of the database, in both languages", () => {
    const sql = readFileSync(
      "supabase/migrations/20261230120000_protection_and_notices.sql",
      "utf8",
    );
    const fn = /FUNCTION public\.cc_safeguarding_erasure_settle[\s\S]*?END \$fn\$/.exec(sql)![0];
    const codes = [...fn.matchAll(/RAISE EXCEPTION '([a-z_]+)'/g)].map((m) => m[1]!);
    expect(new Set(codes)).toEqual(
      new Set(["not_found", "mfa_required", "bad_reason", "no_erasure_request", "close_first"]),
    );
    expect(fn).toContain(`NOT BETWEEN ${FLAG_REASON_MIN} AND ${FLAG_REASON_MAX}`);
    const ui = readFileSync("src/components/admin/contact-center/TicketQueue.tsx", "utf8");
    for (const code of codes) {
      expect(ticketError(code), code).toBe(code);
      expect(ui.match(new RegExp(`^ {6}${code}: ?$|^ {6}${code}: "`, "gm")), code).toHaveLength(2);
    }
  });
});
