import { describe, expect, it } from "vitest";

import { groupRows, isOverdue, type QueueItem } from "./queue";

const NOW = Date.parse("2026-11-27T12:00:00Z");
const item = (i: number, hours: number): QueueItem =>
  ({
    key: `k${i}`,
    source: "conflict",
    kind: "conflict",
    id: `c${i}`,
    country_code: "LK",
    orphan_id: null,
    title: `DEMO-${i}`,
    subtitle: "",
    created_at: new Date(NOW - hours * 3_600_000).toISOString(),
    severity: "warning",
    mine: false,
    can_settle: true,
  }) as unknown as QueueItem;

describe("today groups count the whole group (one number for tile and heading)", () => {
  it("23 overdue items show 20 rows but the heading says 23, like the tile", () => {
    const items = Array.from({ length: 23 }, (_, i) => item(i, 100 + i));
    const tile = items.filter((i) => i.can_settle && isOverdue(i, NOW)).length;
    const { grouped, totals } = groupRows(items, NOW, 20);
    expect(grouped.overdue).toHaveLength(20);
    expect(totals.overdue).toBe(23);
    expect(totals.overdue).toBe(tile);
  });
});
