import { describe, expect, it } from "vitest";

import { countOrgFiles, orderOrgFiles, orgFileGroup } from "@/lib/org-files";

const f = (id: string, status: string, kinds: string[] = []) => ({
  id,
  status,
  review_notes: kinds.map((kind) => ({ kind })),
});

describe("the organization's files by what they ask of it", () => {
  it("a published file with a returned report needs the organization again", () => {
    expect(orgFileGroup(f("a", "approved", ["report_returned"]))).toBe("needs");
    // a settled edit note is news, not work
    expect(orgFileGroup(f("a", "approved", ["edit_approved"]))).toBe("live");
    expect(orgFileGroup({ status: "approved" })).toBe("live");
  });

  it("puts work first and keeps the database order inside each group", () => {
    const list = [
      f("1", "approved"),
      f("2", "draft"),
      f("3", "archived"),
      f("4", "submitted"),
      f("5", "rejected"),
      f("6", "fully_sponsored"),
    ];
    expect(orderOrgFiles(list).map((x) => x.id)).toEqual(["2", "5", "4", "1", "6", "3"]);
    expect(list[0]!.id).toBe("1");
  });

  it("counts every file once, unknown states included", () => {
    const n = countOrgFiles([f("1", "approved"), f("2", "draft"), f("3", "new_state")]);
    expect(n).toEqual({ needs: 1, review: 0, live: 1, other: 1 });
  });
});
