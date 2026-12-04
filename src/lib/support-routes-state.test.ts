import { describe, expect, it } from "vitest";
import { routesStateOf } from "./support-routes-state";

describe("routesStateOf", () => {
  it("open only when a published route exists", () => {
    expect(routesStateOf({ featured: [{}], others: [], currencies: ["USD"] })).toBe("open");
    expect(routesStateOf({ featured: [], others: [], currencies: [] })).toBe("closed");
  });
  it("unknown while loading or after a failed read", () => {
    expect(routesStateOf(undefined)).toBe("unknown");
    expect(routesStateOf({ featured: [{}] }, true)).toBe("unknown");
  });
});
