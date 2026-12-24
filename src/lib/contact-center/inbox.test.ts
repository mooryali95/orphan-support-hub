import { describe, expect, it } from "vitest";

import {
  NO_FILTERS,
  countriesOf,
  filterTickets,
  hasTemplateVariable,
  officerWaiting,
  savedReplyText,
  ticketError,
  type Breach,
  type TicketRow,
} from "@/lib/contact-center/tickets";

const ok: Breach = { first_response: false, resolution: false, escalation: false };
const late: Breach = { ...ok, first_response: true };
const rows = [
  { id: "a", country: "LK", status: "open" as const, priority: "high" as const, breach: late },
  { id: "b", country: "PK", status: "pending" as const, priority: "normal" as const, breach: ok },
  { id: "c", country: null, status: "open" as const, priority: "urgent" as const, breach: ok },
];

describe("filterTickets", () => {
  it("keeps everything without filters", () => {
    expect(filterTickets(rows, NO_FILTERS)).toHaveLength(3);
  });
  it("combines country, status, priority and breach", () => {
    expect(filterTickets(rows, { ...NO_FILTERS, country: "LK" }).map((r) => r.id)).toEqual(["a"]);
    expect(filterTickets(rows, { ...NO_FILTERS, status: "open" }).map((r) => r.id)).toEqual([
      "a",
      "c",
    ]);
    expect(filterTickets(rows, { ...NO_FILTERS, priority: "urgent" }).map((r) => r.id)).toEqual([
      "c",
    ]);
    expect(filterTickets(rows, { ...NO_FILTERS, breachOnly: true }).map((r) => r.id)).toEqual([
      "a",
    ]);
    expect(filterTickets(rows, { ...NO_FILTERS, country: "PK", breachOnly: true })).toEqual([]);
  });
});

describe("officerWaiting", () => {
  const report = (over: Partial<TicketRow>) =>
    ({
      status: "open",
      first_responded_at: null,
      escalated: false,
      erasure_waiting: false,
      ...over,
    }) as TicketRow;
  it("counts what nobody answered or escalated, and an unsettled erasure", () => {
    expect(officerWaiting([])).toBe(0);
    expect(
      officerWaiting([
        report({}),
        report({ first_responded_at: "2026-12-01T00:00:00Z" }),
        report({ escalated: true }),
        report({ status: "resolved" }),
        report({ status: "resolved", escalated: true, erasure_waiting: true }),
      ]),
    ).toBe(2);
  });
});

describe("countriesOf", () => {
  it("lists distinct countries, sorted, without null", () => {
    expect(countriesOf([...rows, { country: "LK" }])).toEqual(["LK", "PK"]);
  });
});

describe("reply text rules (mirror cc_ticket_reply and cc_saved_replies)", () => {
  it("refuses template variables in free text", () => {
    expect(hasTemplateVariable("مرحباً {{child_name}}")).toBe(true);
    expect(hasTemplateVariable("شكراً لتواصلك.")).toBe(false);
  });
  it("picks the contact's language and falls back to Arabic", () => {
    const r = { body_ar: "شكراً", body_en: "Thanks" };
    expect(savedReplyText(r, "en")).toBe("Thanks");
    expect(savedReplyText(r, "ar")).toBe("شكراً");
    expect(savedReplyText({ body_ar: "شكراً", body_en: null }, "en")).toBe("شكراً");
  });
  it("maps reply errors", () => {
    expect(ticketError("reply_cap")).toBe("reply_cap");
    expect(ticketError("bad_body")).toBe("bad_body");
    expect(ticketError("cc_no_address")).toBe("failed");
  });
});
