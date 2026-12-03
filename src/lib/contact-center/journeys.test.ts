import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { checkJourney, journeyError, stepOffsets, type JourneyDraft } from "./journeys";

const ok: JourneyDraft = {
  key: "report_thanks",
  trigger: "office_report_published",
  nameAr: "تقرير للكافلين",
  nameEn: "Report for sponsors",
  steps: [{ key: "thanks", wait_hours: 0, template_key: "impact_report" }],
};

describe("checkJourney", () => {
  it("accepts a valid draft", () => expect(checkJourney(ok)).toBeNull());

  it("refuses system journeys and unknown triggers", () => {
    expect(checkJourney({ ...ok, key: "guest_reminders" })).toBe("system_journey");
    expect(checkJourney({ ...ok, trigger: "child_exit" as never })).toBe("bad_trigger");
  });

  it("refuses bad steps", () => {
    expect(checkJourney({ ...ok, steps: [] })).toBe("bad_steps");
    expect(
      checkJourney({ ...ok, steps: [{ key: "a1", wait_hours: 1.5, template_key: "impact" }] }),
    ).toBe("bad_steps");
    expect(
      checkJourney({ ...ok, steps: [{ key: "a1", wait_hours: 2161, template_key: "impact" }] }),
    ).toBe("bad_steps");
    expect(checkJourney({ ...ok, steps: [{ ...ok.steps[0]!, template_key: null }] })).toBe(
      "bad_steps",
    );
    expect(checkJourney({ ...ok, steps: [ok.steps[0]!, ok.steps[0]!] })).toBe("bad_steps");
  });

  it("maps unknown errors to failed", () => {
    expect(journeyError("four_eyes")).toBe("four_eyes");
    expect(journeyError("boom")).toBe("failed");
  });

  it("offsets accumulate from enrolment", () => {
    expect(stepOffsets([{ wait_hours: 0 }, { wait_hours: 24 }, { wait_hours: 48 }])).toEqual([
      0, 24, 72,
    ]);
  });
});

describe("journey migration", () => {
  const sql = readFileSync(
    "supabase/migrations/20261226102000_contact_center_journeys.sql",
    "utf8",
  );

  it("sends authored steps only through cc_enqueue and re-checks the sponsorship", () => {
    expect(sql).toMatch(/cc_journey_sponsorship_live\(_e\.sponsorship_id\)/);
    expect(sql).toMatch(/public\.cc_enqueue\(_e\.contact_id/);
    expect(sql).toMatch(/public\.cc_enqueue\(_contact, 'service'/);
  });

  it("keeps guest reminders on their named writers", () => {
    expect(sql).toMatch(/public\.guest_enqueue_guest_reminders\(_limit\)/);
  });
});
